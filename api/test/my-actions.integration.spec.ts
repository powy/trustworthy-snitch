import type { NestExpressApplication } from '@nestjs/platform-express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { itemShares } from '../src/db/schema.js';
import {
  EXTRACT_ITEM_TEXTS,
  EXTRACT_MEETING,
  EXTRACT_TURNS,
  itemSchema,
  itemsPath,
  startExtractionApp,
  type ItemBody,
  type UserAgent,
} from './helpers/extraction-data.js';
import {
  itemPath,
  itemWithText,
  runExtractionAndListItems,
} from './helpers/items-fixtures.js';
import { createTestResources } from './helpers/test-resources.js';

const EXTRACT_MEETING_TITLE = `Réunion ${EXTRACT_MEETING}`;
const MY_ACTIONS_PATH = '/api/my-actions';

const EARLY_ACTION_TEXT = 'Relire le cahier des charges des fûts';
const LATE_ACTION_TEXT = 'Commander les bouchons de la saison';
const UNDATED_ACTION_TEXT = 'Ranger la réserve de houblon';
const DONE_ACTION_TEXT = 'Étiqueter les caisses de la semaine';
const DROPPED_ACTION_TEXT = 'Repeindre la salle de dégustation';
const REJECTED_ACTION_TEXT = 'Changer le logo des bouteilles';
const DECISION_TEXT = 'Garder le même fournisseur de malt';
const OTHER_OWNER_ACTION_TEXT = 'Nettoyer le tableau des commandes';

// Exact keys: a missing or an extra key (a source turn, a participant) fails.
const sharedItemSchema = z.strictObject({
  id: z.string(),
  type: z.enum(['action', 'decision']),
  text: z.string(),
  owner: z.strictObject({
    kind: z.enum(['user', 'external', 'name']),
    name: z.string(),
  }),
  dueText: z.string().nullable(),
  dueDate: z.string().nullable(),
  actionStatus: z.enum(['open', 'done', 'dropped']).nullable(),
  reviewState: z.enum(['proposed', 'validated', 'rejected']),
  meeting: z.strictObject({
    id: z.string().nullable(),
    title: z.string(),
    startedAt: z.string(),
  }),
  sharedBy: z.strictObject({ name: z.string() }).nullable(),
  sharedAt: z.string().nullable(),
});

const myActionsResponseSchema = z.strictObject({
  actions: z.array(sharedItemSchema),
});

describe('the open actions of the current user', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  // The extract meeting after its extraction by g3: g3 and g4 are participants,
  // g2 the owner (a participant too, MEET-R1), g1 and g5 have no access. The
  // supplier sheet is an action owned by g3; the seasonal brew an action owned
  // by g2 by default.
  async function startWithItems() {
    const started = await startExtractionApp(resources);
    app = started.app;
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);
    const member = await started.agentOf('user-test-g3');
    const listed = await runExtractionAndListItems(member, meetingId);
    return {
      ...started,
      meetingId,
      member,
      supplierSheet: itemWithText(listed, EXTRACT_ITEM_TEXTS.supplierSheet),
      seasonalBrew: itemWithText(listed, EXTRACT_ITEM_TEXTS.seasonalBrew),
    };
  }

  type Started = Awaited<ReturnType<typeof startWithItems>>;

  async function addItem(
    started: Started,
    body: Readonly<Record<string, unknown>>,
  ): Promise<ItemBody> {
    const response = await started.member
      .post(itemsPath(started.meetingId))
      .send(body);
    expect(response.status).toBe(201);
    return itemSchema.parse(response.body);
  }

  async function patchItem(
    agent: UserAgent,
    item: ItemBody,
    body: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    const response = await agent.patch(itemPath(item.id)).send(body);
    expect(response.status).toBe(200);
  }

  async function myActionsOf(started: Started, userSourceId: string) {
    const agent = await started.agentOf(userSourceId);
    const response = await agent.get(MY_ACTIONS_PATH);
    expect(response.status, userSourceId).toBe(200);
    return {
      body: response.body,
      actions: myActionsResponseSchema.parse(response.body).actions,
    };
  }

  it('SHARE-R10: the owner receives their open actions from the meetings they are a member of, soonest deadline first and those without a date last', async () => {
    const started = await startWithItems();
    const { member, meetingId } = started;
    const ownerId = await started.userIdOf('user-test-g3');
    const ownedByMember = { owner: { userId: ownerId } };
    await addItem(started, {
      type: 'action',
      text: EARLY_ACTION_TEXT,
      dueDate: '2026-03-04',
      ...ownedByMember,
    });
    await addItem(started, {
      type: 'action',
      text: LATE_ACTION_TEXT,
      dueDate: '2026-03-10',
      ...ownedByMember,
    });
    await addItem(started, {
      type: 'action',
      text: UNDATED_ACTION_TEXT,
      ...ownedByMember,
    });
    const done = await addItem(started, {
      type: 'action',
      text: DONE_ACTION_TEXT,
      dueDate: '2026-03-05',
      ...ownedByMember,
    });
    await patchItem(member, done, { actionStatus: 'done' });
    const dropped = await addItem(started, {
      type: 'action',
      text: DROPPED_ACTION_TEXT,
      dueDate: '2026-03-05',
      ...ownedByMember,
    });
    await patchItem(member, dropped, { actionStatus: 'dropped' });
    const rejected = await addItem(started, {
      type: 'action',
      text: REJECTED_ACTION_TEXT,
      dueDate: '2026-03-05',
      ...ownedByMember,
    });
    await patchItem(member, rejected, { reviewState: 'rejected' });
    await addItem(started, {
      type: 'decision',
      text: DECISION_TEXT,
      ...ownedByMember,
    });
    await addItem(started, {
      type: 'action',
      text: OTHER_OWNER_ACTION_TEXT,
      dueDate: '2026-03-04',
      owner: { userId: await started.userIdOf('user-test-g4') },
    });

    const { actions } = await myActionsOf(started, 'user-test-g3');

    expect(actions.map(({ text }) => text)).toEqual([
      EARLY_ACTION_TEXT,
      EXTRACT_ITEM_TEXTS.supplierSheet,
      LATE_ACTION_TEXT,
      UNDATED_ACTION_TEXT,
    ]);
    for (const action of actions) {
      expect(action.type, action.text).toBe('action');
      expect(action.actionStatus, action.text).toBe('open');
      expect(action.owner, action.text).toEqual({
        kind: 'user',
        name: 'Ismaël Testeur',
      });
      expect(action.meeting.id, action.text).toBe(meetingId);
      expect(action.meeting.title, action.text).toBe(EXTRACT_MEETING_TITLE);
      expect(Date.parse(action.meeting.startedAt), action.text).toBe(
        Date.parse('2026-03-02T09:00:00Z'),
      );
      expect(action.sharedBy, action.text).toBeNull();
      expect(action.sharedAt, action.text).toBeNull();
    }
    expect(actions.map(({ dueDate }) => dueDate)).toEqual([
      '2026-03-04',
      '2026-03-06',
      '2026-03-10',
      null,
    ]);
  });

  it('SHARE-R11: an action owned by a user in a meeting they cannot see, and not shared with them, is absent', async () => {
    const started = await startWithItems();
    const { member, supplierSheet, seasonalBrew } = started;
    const outsiderId = await started.userIdOf('user-test-g5');
    const adminId = await started.userIdOf('user-test-g1');
    await patchItem(member, supplierSheet, { owner: { userId: outsiderId } });
    await patchItem(member, seasonalBrew, { owner: { userId: adminId } });

    const ownerWithoutAccess = await myActionsOf(started, 'user-test-g5');
    // The admin has no access to the meeting either.
    const adminWithoutAccess = await myActionsOf(started, 'user-test-g1');
    // The route works for the participant who gave the action away.
    const formerOwner = await myActionsOf(started, 'user-test-g3');

    expect(ownerWithoutAccess.actions).toEqual([]);
    expect(adminWithoutAccess.actions).toEqual([]);
    expect(formerOwner.actions).toEqual([]);
    for (const { body } of [ownerWithoutAccess, adminWithoutAccess]) {
      expect(JSON.stringify(body)).not.toContain(
        EXTRACT_ITEM_TEXTS.supplierSheet,
      );
      expect(JSON.stringify(body)).not.toContain(
        EXTRACT_ITEM_TEXTS.seasonalBrew,
      );
    }
  });

  it('SHARE-R10, SHARE-R11: once shared with its owner who cannot see the meeting, the action is present with who shared it and when and no meeting id, until it is done', async () => {
    const started = await startWithItems();
    const { member, supplierSheet } = started;
    const db = started.database.db;
    const outsiderId = await started.userIdOf('user-test-g5');
    await patchItem(member, supplierSheet, { owner: { userId: outsiderId } });
    expect((await myActionsOf(started, 'user-test-g5')).actions).toEqual([]);
    const sharing = await member
      .post(`/api/items/${supplierSheet.id}/shares`)
      .send({ userId: outsiderId });
    expect(sharing.status).toBe(204);
    const [storedShare] = await db
      .select()
      .from(itemShares)
      .where(eq(itemShares.userId, outsiderId));

    const { body, actions } = await myActionsOf(started, 'user-test-g5');

    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({
      id: supplierSheet.id,
      text: EXTRACT_ITEM_TEXTS.supplierSheet,
      owner: { kind: 'user', name: 'Kévin Testeur' },
      meeting: { id: null, title: EXTRACT_MEETING_TITLE },
      sharedBy: { name: 'Ismaël Testeur' },
      sharedAt: storedShare?.createdAt.toISOString(),
    });
    const bodyText = JSON.stringify(body);
    for (const turn of EXTRACT_TURNS) {
      expect(bodyText).not.toContain(turn.text);
    }
    expect(bodyText).not.toContain('sourceTurns');

    await patchItem(member, supplierSheet, { actionStatus: 'done' });

    expect((await myActionsOf(started, 'user-test-g5')).actions).toEqual([]);
  });

  it('SHARE-R10: an action shared with its owner who is a participant comes once, without a sharer', async () => {
    const started = await startWithItems();
    const { member, supplierSheet, meetingId } = started;
    const participantId = await started.userIdOf('user-test-g4');
    await patchItem(member, supplierSheet, {
      owner: { userId: participantId },
    });
    const sharing = await member
      .post(`/api/items/${supplierSheet.id}/shares`)
      .send({ userId: participantId });
    expect(sharing.status).toBe(204);

    const { actions } = await myActionsOf(started, 'user-test-g4');

    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({
      id: supplierSheet.id,
      text: EXTRACT_ITEM_TEXTS.supplierSheet,
      sharedBy: null,
      sharedAt: null,
      meeting: { id: meetingId },
    });
  });
});
