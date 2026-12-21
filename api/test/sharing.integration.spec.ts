import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { extractionRuns, itemShares, items, users } from '../src/db/schema.js';
import {
  EXTRACT_ITEM_TEXTS,
  EXTRACT_MEETING,
  EXTRACT_TURNS,
  startExtractionApp,
  startRun,
  waitForRunToFinish,
  type ItemBody,
  type UserAgent,
} from './helpers/extraction-data.js';
import {
  itemPath,
  itemRowOf,
  itemWithText,
  listedItemsOf,
  runExtractionAndListItems,
} from './helpers/items-fixtures.js';
import { createTestResources } from './helpers/test-resources.js';

const EXTRACT_MEETING_TITLE = `Réunion ${EXTRACT_MEETING}`;
const EXTRACT_MEETING_STARTED_AT = '2026-03-02T09:00:00Z';

const sharesPath = (itemId: string) => `/api/items/${itemId}/shares`;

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

const sharedItemsResponseSchema = z.strictObject({
  items: z.array(sharedItemSchema),
});

const itemSharesResponseSchema = z.strictObject({
  shares: z.array(
    z.strictObject({
      userId: z.string(),
      name: z.string(),
      sharedBy: z.strictObject({ name: z.string() }),
      sharedAt: z.string(),
    }),
  ),
});

describe('the sharing of an item', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  // The extract meeting after its extraction: g3 and g4 are participants, g2
  // the owner (not a participant), d2 an outside recipient, g1 and g5 have no
  // access. Items and users are found by their text and their source id.
  async function startWithItems() {
    const started = await startExtractionApp(resources);
    app = started.app;
    const db = started.database.db;
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);
    const member = await started.agentOf('user-test-g3');
    const listed = await runExtractionAndListItems(member, meetingId);
    const supplierSheet = itemWithText(
      listed,
      EXTRACT_ITEM_TEXTS.supplierSheet,
    );
    const seasonalBrew = itemWithText(listed, EXTRACT_ITEM_TEXTS.seasonalBrew);
    const [gammaMember] = await db
      .select({ organizationId: users.organizationId })
      .from(users)
      .where(eq(users.sourceId, 'user-test-g3'));
    if (gammaMember === undefined) {
      throw new Error('user g3 was not loaded');
    }
    return {
      ...started,
      db,
      meetingId,
      member,
      supplierSheet,
      seasonalBrew,
      gammaOrganizationId: gammaMember.organizationId,
    };
  }

  type Started = Awaited<ReturnType<typeof startWithItems>>;

  async function share(agent: UserAgent, item: ItemBody, recipientId: string) {
    return agent.post(sharesPath(item.id)).send({ userId: recipientId });
  }

  async function sharedItemsOf(started: Started, userSourceId: string) {
    const agent = await started.agentOf(userSourceId);
    const response = await agent.get('/api/shared-items');
    expect(response.status, userSourceId).toBe(200);
    return sharedItemsResponseSchema.parse(response.body).items;
  }

  it('SHARE-R1: a member shares an item with a colleague outside the meeting: 204 and one stored share', async () => {
    const started = await startWithItems();
    const { db, member, supplierSheet } = started;
    const recipientId = await started.userIdOf('user-test-g5');

    const response = await share(member, supplierSheet, recipientId);

    expect(response.status).toBe(204);
    expect(response.text).toBe('');
    const rows = await db.select().from(itemShares);
    expect(rows).toEqual([
      {
        organizationId: started.gammaOrganizationId,
        itemId: supplierSheet.id,
        userId: recipientId,
        sharedBy: await started.userIdOf('user-test-g3'),
        createdAt: expect.any(Date),
      },
    ]);
  });

  it('SHARE-R1: sharing again with the same user answers 204 and changes nothing, also by another member', async () => {
    const started = await startWithItems();
    const { db, member, supplierSheet } = started;
    const recipientId = await started.userIdOf('user-test-g5');
    expect((await share(member, supplierSheet, recipientId)).status).toBe(204);
    const rowsAfterFirstShare = await db.select().from(itemShares);
    expect(rowsAfterFirstShare).toHaveLength(1);

    const again = await share(member, supplierSheet, recipientId);
    const otherMember = await started.agentOf('user-test-g4');
    const byOtherMember = await share(otherMember, supplierSheet, recipientId);

    expect(again.status).toBe(204);
    expect(byOtherMember.status).toBe(204);
    expect(await db.select().from(itemShares)).toEqual(rowsAfterFirstShare);
  });

  it('SHARE-R2: an unknown recipient, a recipient of another organization and the sharer themself answer 422 invalid_recipient and store nothing', async () => {
    const started = await startWithItems();
    const { db, member, supplierSheet } = started;
    // The route exists and a member reaches it: the 422s below are refusals.
    const reachable = await member.get(sharesPath(supplierSheet.id));
    expect(reachable.status).toBe(200);
    const recipientIds = [
      randomUUID(),
      await started.userIdOf('user-test-d2'),
      await started.userIdOf('user-test-g3'),
    ];

    for (const recipientId of recipientIds) {
      const response = await share(member, supplierSheet, recipientId);

      expect(response.status, recipientId).toBe(422);
      expect(response.body.code, recipientId).toBe('invalid_recipient');
    }
    expect(await db.select().from(itemShares)).toEqual([]);
  });

  it('SHARE-R2: a body without userId, with a non-UUID userId or with an extra key answers 400 invalid_request', async () => {
    const started = await startWithItems();
    const { db, member, supplierSheet } = started;
    const recipientId = await started.userIdOf('user-test-g5');
    const reachable = await member.get(sharesPath(supplierSheet.id));
    expect(reachable.status).toBe(200);
    const invalidBodies: readonly object[] = [
      {},
      { foo: 'bar' },
      { userId: 'not-a-uuid' },
      { userId: 42 },
      { userId: null },
      { userId: recipientId, sharedBy: recipientId },
    ];

    for (const body of invalidBodies) {
      const response = await member
        .post(sharesPath(supplierSheet.id))
        .send(body);

      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(response.body.code, JSON.stringify(body)).toBe('invalid_request');
    }
    expect(await db.select().from(itemShares)).toEqual([]);
  });

  it('SHARE-R3: the database refuses an item share whose recipient is of another organization', async () => {
    const started = await startWithItems();
    const { db, supplierSheet, gammaOrganizationId } = started;
    const sharerId = await started.userIdOf('user-test-g3');
    const outsideRecipientId = await started.userIdOf('user-test-d2');
    const colleagueId = await started.userIdOf('user-test-g5');
    const [deltaMember] = await db
      .select({ organizationId: users.organizationId })
      .from(users)
      .where(eq(users.id, outsideRecipientId));
    if (deltaMember === undefined) {
      throw new Error('user d2 was not loaded');
    }

    await expect(
      db.insert(itemShares).values({
        organizationId: gammaOrganizationId,
        itemId: supplierSheet.id,
        userId: outsideRecipientId,
        sharedBy: sharerId,
      }),
    ).rejects.toMatchObject({ cause: { constraint: 'item_shares_user_fk' } });
    await expect(
      db.insert(itemShares).values({
        organizationId: deltaMember.organizationId,
        itemId: supplierSheet.id,
        userId: outsideRecipientId,
        sharedBy: sharerId,
      }),
    ).rejects.toMatchObject({ cause: { code: '23503' } });
    expect(await db.select().from(itemShares)).toEqual([]);
    // The same insert with a colleague is stored: the refusals are the keys'.
    await db.insert(itemShares).values({
      organizationId: gammaOrganizationId,
      itemId: supplierSheet.id,
      userId: colleagueId,
      sharedBy: sharerId,
    });
    expect(await db.select().from(itemShares)).toHaveLength(1);
  });

  it('SHARE-R4: the outside recipient of the meeting, a colleague without access and an admin without access get 404 on POST and GET of the item’s shares, and nothing is stored', async () => {
    const started = await startWithItems();
    const { db, member, supplierSheet } = started;
    const recipientId = await started.userIdOf('user-test-g5');
    // The route exists and a member reaches it: the 404s below are refusals.
    const reachable = await member.get(sharesPath(supplierSheet.id));
    expect(reachable.status).toBe(200);
    const unknownItemPost = await share(
      member,
      { ...supplierSheet, id: randomUUID() },
      recipientId,
    );
    expect(unknownItemPost.status).toBe(404);
    expect(unknownItemPost.body.code).toBe('not_found');

    for (const userSourceId of [
      'user-test-d2',
      'user-test-g5',
      'user-test-g1',
    ]) {
      const agent = await started.agentOf(userSourceId);

      const posted = await share(agent, supplierSheet, recipientId);
      const read = await agent.get(sharesPath(supplierSheet.id));

      expect(posted.status, `POST ${userSourceId}`).toBe(404);
      expect(posted.body, `POST ${userSourceId}`).toEqual(unknownItemPost.body);
      expect(read.status, `GET ${userSourceId}`).toBe(404);
      expect(read.body.code, `GET ${userSourceId}`).toBe('not_found');
    }
    for (const unknownItemId of [randomUUID(), 'not-a-uuid', '123']) {
      const posted = await member
        .post(sharesPath(unknownItemId))
        .send({ userId: recipientId });
      const read = await member.get(sharesPath(unknownItemId));

      expect(posted.status, `POST ${unknownItemId}`).toBe(404);
      expect(posted.body.code, `POST ${unknownItemId}`).toBe('not_found');
      expect(read.status, `GET ${unknownItemId}`).toBe(404);
      expect(read.body.code, `GET ${unknownItemId}`).toBe('not_found');
    }
    expect(await db.select().from(itemShares)).toEqual([]);
  });

  it('SHARE-R5: a member reads the recipients of an item', async () => {
    const started = await startWithItems();
    const { member, supplierSheet, seasonalBrew } = started;
    const adminId = await started.userIdOf('user-test-g1');
    const colleagueId = await started.userIdOf('user-test-g5');
    // The colleague is shared first: the answer is ordered by name, not by time.
    expect((await share(member, supplierSheet, colleagueId)).status).toBe(204);
    expect((await share(member, supplierSheet, adminId)).status).toBe(204);
    const otherMember = await started.agentOf('user-test-g4');

    const response = await otherMember.get(sharesPath(supplierSheet.id));

    expect(response.status).toBe(200);
    const { shares } = itemSharesResponseSchema.parse(response.body);
    expect(shares.map(({ userId, name }) => ({ userId, name }))).toEqual([
      { userId: adminId, name: 'Gisèle Testeur' },
      { userId: colleagueId, name: 'Kévin Testeur' },
    ]);
    for (const { sharedBy, sharedAt } of shares) {
      expect(sharedBy).toEqual({ name: 'Ismaël Testeur' });
      expect(new Date(sharedAt).toISOString()).toBe(sharedAt);
    }
    const unshared = await otherMember.get(sharesPath(seasonalBrew.id));
    expect(unshared.status).toBe(200);
    expect(unshared.body).toEqual({ shares: [] });
  });

  it('SHARE-R6: the recipient reads the shared item with the meeting’s title and date, who shared it and when', async () => {
    const started = await startWithItems();
    const { db, member, supplierSheet, seasonalBrew } = started;
    const recipientId = await started.userIdOf('user-test-g5');
    expect((await share(member, supplierSheet, recipientId)).status).toBe(204);
    // An item shared with someone else only is not in the recipient's list.
    const otherId = await started.userIdOf('user-test-g4');
    expect((await share(member, seasonalBrew, otherId)).status).toBe(204);
    const [storedShare] = await db
      .select()
      .from(itemShares)
      .where(eq(itemShares.userId, recipientId));

    const received = await sharedItemsOf(started, 'user-test-g5');

    expect(received).toHaveLength(1);
    expect(received[0]).toEqual({
      id: supplierSheet.id,
      // The date is checked below, as an instant.
      type: 'action',
      text: EXTRACT_ITEM_TEXTS.supplierSheet,
      owner: { kind: 'user', name: 'Ismaël Testeur' },
      dueText: 'vendredi',
      dueDate: '2026-03-06',
      actionStatus: 'open',
      reviewState: 'proposed',
      meeting: {
        id: null,
        title: EXTRACT_MEETING_TITLE,
        startedAt: received[0]?.meeting.startedAt,
      },
      sharedBy: { name: 'Ismaël Testeur' },
      sharedAt: storedShare?.createdAt.toISOString(),
    });
    expect(Date.parse(received[0]?.meeting.startedAt ?? '')).toBe(
      Date.parse(EXTRACT_MEETING_STARTED_AT),
    );
    const adminResponse = await (
      await started.agentOf('user-test-g1')
    ).get('/api/shared-items');
    expect(adminResponse.body).toEqual({ items: [] });
  });

  it('SHARE-R7: a shared item carries no source turn, no transcript text and no participant, and the meeting id only with access', async () => {
    const started = await startWithItems();
    const { member, supplierSheet, meetingId } = started;
    const colleagueWithoutAccessId = await started.userIdOf('user-test-g5');
    const participantId = await started.userIdOf('user-test-g4');
    expect(
      (await share(member, supplierSheet, colleagueWithoutAccessId)).status,
    ).toBe(204);
    expect((await share(member, supplierSheet, participantId)).status).toBe(
      204,
    );

    for (const [userSourceId, expectedMeetingId] of [
      ['user-test-g5', null],
      ['user-test-g4', meetingId],
    ] as const) {
      const agent = await started.agentOf(userSourceId);
      const response = await agent.get('/api/shared-items');

      expect(response.status, userSourceId).toBe(200);
      const parsed = sharedItemsResponseSchema.parse(response.body);
      expect(parsed.items, userSourceId).toHaveLength(1);
      expect(parsed.items[0]?.meeting.id, userSourceId).toBe(expectedMeetingId);
      const body = JSON.stringify(response.body);
      for (const turn of EXTRACT_TURNS) {
        expect(body, userSourceId).not.toContain(turn.text);
      }
      for (const forbidden of ['sourceTurns', 'participants', 'transcript']) {
        expect(body, userSourceId).not.toContain(forbidden);
      }
    }
  });

  it('SHARE-R8: the recipient of an item share without meeting access gets 404 on the meeting, its transcript, its items and the change of the item', async () => {
    const started = await startWithItems();
    const { db, member, supplierSheet, meetingId } = started;
    const recipientId = await started.userIdOf('user-test-g5');
    expect((await share(member, supplierSheet, recipientId)).status).toBe(204);
    const recipient = await started.agentOf('user-test-g5');
    const rowBefore = await itemRowOf(db, supplierSheet.id);

    const refusals = {
      meeting: await recipient.get(`/api/meetings/${meetingId}`),
      transcript: await recipient.get(`/api/meetings/${meetingId}/transcript`),
      items: await recipient.get(`/api/meetings/${meetingId}/items`),
      patch: await recipient
        .patch(itemPath(supplierSheet.id))
        .send({ reviewState: 'validated' }),
      // Holding an item share lets the recipient neither read who else
      // received the item nor share it again.
      readShares: await recipient.get(`/api/items/${supplierSheet.id}/shares`),
      shareAgain: await recipient
        .post(`/api/items/${supplierSheet.id}/shares`)
        .send({ userId: await started.userIdOf('user-test-g1') }),
    };

    for (const [route, response] of Object.entries(refusals)) {
      expect(response.status, route).toBe(404);
      expect(response.body.code, route).toBe('not_found');
    }
    expect(await itemRowOf(db, supplierSheet.id)).toEqual(rowBefore);
    expect(
      await db
        .select()
        .from(itemShares)
        .where(eq(itemShares.itemId, supplierSheet.id)),
    ).toHaveLength(1);
  });

  it('SHARE-R6 (EXT-D5): a new extraction keeps a shared item that no human changed, and its share', async () => {
    const started = await startWithItems();
    const { db, member, supplierSheet, meetingId } = started;
    const recipientId = await started.userIdOf('user-test-g5');
    expect((await share(member, supplierSheet, recipientId)).status).toBe(204);
    const shareBefore = await db.select().from(itemShares);
    expect(shareBefore).toHaveLength(1);
    expect((await itemRowOf(db, supplierSheet.id)).touchedByHuman).toBe(false);
    const unsharedIdsBefore = (await listedItemsOf(member, meetingId))
      .map(({ id }) => id)
      .filter((id) => id !== supplierSheet.id);
    expect(unsharedIdsBefore.length).toBeGreaterThan(0);
    // A run is started again only when the input changed.
    await db
      .update(extractionRuns)
      .set({ inputFingerprint: 'stale' })
      .where(eq(extractionRuns.meetingId, meetingId));

    const second = await startRun(member, meetingId);
    expect(second.status).toBe(202);
    const secondRun = await waitForRunToFinish(member, meetingId);

    expect(secondRun.status).toBe('done');
    const listedAfter = await listedItemsOf(member, meetingId);
    // SHARE-D5: the shared item is kept, marked, and the new extraction's own
    // copy of it appears beside it.
    const sameText = listedAfter.filter(
      (item) => item.text === EXTRACT_ITEM_TEXTS.supplierSheet,
    );
    expect(sameText).toHaveLength(2);
    const kept = sameText.find((item) => item.id === supplierSheet.id);
    expect(kept?.newerExtraction).toBe(true);
    expect(
      sameText.find((item) => item.id !== supplierSheet.id)?.newerExtraction,
    ).toBe(false);
    // Only the shared item is kept: the others were replaced.
    const idsAfter = listedAfter.map(({ id }) => id);
    for (const unsharedId of unsharedIdsBefore) {
      expect(idsAfter).not.toContain(unsharedId);
    }
    expect(await db.select().from(itemShares)).toEqual(shareBefore);
    expect(
      (await db.select().from(items).where(eq(items.id, supplierSheet.id)))
        .length,
    ).toBe(1);
    const received = await sharedItemsOf(started, 'user-test-g5');
    expect(received.map(({ id }) => id)).toEqual([supplierSheet.id]);
  });
});
