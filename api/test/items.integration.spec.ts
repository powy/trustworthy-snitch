import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { eq } from 'drizzle-orm';
import { extractionRuns, itemSources, items } from '../src/db/schema.js';
import {
  EXTRACT_ITEM_TEXTS,
  EXTRACT_MEETING,
  EXTRACT_TURNS,
  OPEN_MEETING,
  itemSchema,
  itemsPath,
  startExtractionApp,
  type ItemBody,
} from './helpers/extraction-data.js';
import {
  externalParticipantIdOf,
  itemPath,
  itemRowOf,
  itemWithText,
  listedItemsOf,
  runExtractionAndListItems,
} from './helpers/items-fixtures.js';
import { createTestResources } from './helpers/test-resources.js';

describe('the correction of an item', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  // The extract meeting after its extraction: g3 is a participant (member
  // access), g2 the owner; items are found by their text, never by an id.
  async function startWithItems() {
    const started = await startExtractionApp(resources);
    app = started.app;
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);
    const member = await started.agentOf('user-test-g3');
    const listed = await runExtractionAndListItems(member, meetingId);
    const db = started.database.db;
    return {
      started,
      db,
      meetingId,
      member,
      listed,
      itemOf: (text: string): ItemBody => itemWithText(listed, text),
    };
  }

  it('ITEM-R3: a text of 0 or 2001 characters, or only spaces, answers 400 invalid_request and changes nothing', async () => {
    const { db, member, itemOf } = await startWithItems();
    const item = itemOf(EXTRACT_ITEM_TEXTS.supplierSheet);
    const rowBefore = await itemRowOf(db, item.id);
    const invalidTexts = ['', '   ', 'x'.repeat(2001), 'Texte\u0000piégé'];

    for (const text of invalidTexts) {
      const response = await member.patch(itemPath(item.id)).send({ text });

      expect(response.status, `${text.length} characters`).toBe(400);
      expect(response.body.code).toBe('invalid_request');
    }
    for (const text of [42, null, ['a']]) {
      const response = await member.patch(itemPath(item.id)).send({ text });

      expect(response.status, JSON.stringify(text)).toBe(400);
      expect(response.body.code).toBe('invalid_request');
    }
    expect(await itemRowOf(db, item.id)).toEqual(rowBefore);

    const longestText = 'x'.repeat(2000);
    const accepted = await member
      .patch(itemPath(item.id))
      .send({ text: longestText });
    expect(accepted.status).toBe(200);
    expect(itemSchema.parse(accepted.body).text).toBe(longestText);
  });

  it('ITEM-R1: a member changes the text, the owner and the review state and gets the item back', async () => {
    const { started, meetingId, member, itemOf } = await startWithItems();
    const item = itemOf(EXTRACT_ITEM_TEXTS.tankRound);
    expect(item.reviewState).toBe('proposed');
    const newOwnerId = await started.userIdOf('user-test-g4');

    const response = await member.patch(itemPath(item.id)).send({
      text: 'Nettoyer les cuves et les tuyaux',
      owner: { userId: newOwnerId },
      reviewState: 'validated',
    });

    expect(response.status).toBe(200);
    const patched = itemSchema.parse(response.body);
    expect(patched).toEqual({
      ...item,
      text: 'Nettoyer les cuves et les tuyaux',
      owner: { kind: 'user', id: newOwnerId, name: 'Jeanne Testeur' },
      ownerIsDefault: false,
      reviewState: 'validated',
      lastEditedBy: { name: 'Ismaël Testeur' },
      lastEditedAt: patched.lastEditedAt,
    });
    const relisted = itemWithText(
      await listedItemsOf(member, meetingId),
      'Nettoyer les cuves et les tuyaux',
    );
    expect(relisted).toEqual(patched);
  });

  it('ITEM-R1: an outside recipient, a user of the organization without access and an unknown or malformed item id get 404 and change nothing', async () => {
    const { started, db, member, itemOf } = await startWithItems();
    const item = itemOf(EXTRACT_ITEM_TEXTS.supplierSheet);
    // The route exists and a member reaches it: the 404s below are refusals.
    const reachable = await member
      .patch(itemPath(item.id))
      .send({ text: 'Texte du membre' });
    expect(reachable.status).toBe(200);
    const rowsBefore = await db.select().from(items);
    const body = { text: 'Texte refusé', reviewState: 'rejected' };
    const unknown = await member.patch(itemPath(randomUUID())).send(body);
    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe('not_found');

    // d2 is outside (the meeting is shared with them), g5 and g1 have no access.
    for (const userSourceId of [
      'user-test-d2',
      'user-test-g5',
      'user-test-g1',
      'user-test-d1',
    ]) {
      const agent = await started.agentOf(userSourceId);

      const refused = await agent.patch(itemPath(item.id)).send(body);

      expect(refused.status, userSourceId).toBe(404);
      expect(refused.body, userSourceId).toEqual(unknown.body);
      expect(JSON.stringify(refused.body)).not.toContain(item.text);
    }
    for (const malformedId of ['not-a-uuid', '123', 'x'.repeat(40)]) {
      const refused = await member.patch(itemPath(malformedId)).send(body);

      expect(refused.status, malformedId).toBe(404);
      expect(refused.body, malformedId).toEqual(unknown.body);
    }
    expect(await db.select().from(items)).toEqual(rowsBefore);
  });

  it('ITEM-R1: an unknown key or an empty body answers 400 invalid_request', async () => {
    const { db, member, itemOf } = await startWithItems();
    const item = itemOf(EXTRACT_ITEM_TEXTS.supplierSheet);
    const rowBefore = await itemRowOf(db, item.id);
    const invalidBodies: readonly object[] = [
      {},
      { foo: 'bar' },
      { text: 'Texte valide', id: randomUUID() },
      { text: 'Texte valide', origin: 'human' },
      { reviewState: 'archived' },
      { reviewState: 'validated', touchedByHuman: false },
      { newerExtraction: false },
    ];

    for (const body of invalidBodies) {
      const response = await member.patch(itemPath(item.id)).send(body);

      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(response.body.code).toBe('invalid_request');
    }
    expect(await itemRowOf(db, item.id)).toEqual(rowBefore);
  });

  it('ITEM-R2: a PATCH records the editor and the time and marks the item touched by a human', async () => {
    const { db, started, member, itemOf } = await startWithItems();
    const item = itemOf(EXTRACT_ITEM_TEXTS.supplierSheet);
    expect(item.lastEditedBy).toBeNull();
    expect(item.lastEditedAt).toBeNull();
    const rowBefore = await itemRowOf(db, item.id);
    expect(rowBefore.touchedByHuman).toBe(false);
    const beforeRequest = Date.now();

    const response = await member
      .patch(itemPath(item.id))
      .send({ text: 'Texte relu par un participant' });

    const afterRequest = Date.now();
    expect(response.status).toBe(200);
    const patched = itemSchema.parse(response.body);
    expect(patched.lastEditedBy).toEqual({ name: 'Ismaël Testeur' });
    const editedAt = Date.parse(patched.lastEditedAt ?? '');
    expect(editedAt).toBeGreaterThanOrEqual(beforeRequest);
    expect(editedAt).toBeLessThanOrEqual(afterRequest);
    const rowAfter = await itemRowOf(db, item.id);
    expect(rowAfter.touchedByHuman).toBe(true);
    expect(rowAfter.lastEditedBy).toBe(await started.userIdOf('user-test-g3'));
  });

  it('ITEM-R2, ITEM-R17: an item corrected by PATCH is kept by the next extraction, marked until it is validated', async () => {
    const { db, meetingId, member, itemOf } = await startWithItems();
    const item = itemOf(EXTRACT_ITEM_TEXTS.supplierSheet);
    const correctedText = 'Texte corrigé puis extrait de nouveau';
    const corrected = await member
      .patch(itemPath(item.id))
      .send({ text: correctedText });
    expect(corrected.status).toBe(200);
    // A run starts again only when its input changed.
    await db
      .update(extractionRuns)
      .set({ inputFingerprint: 'stale' })
      .where(eq(extractionRuns.meetingId, meetingId));

    const relisted = await runExtractionAndListItems(member, meetingId);

    expect(itemWithText(relisted, correctedText)).toMatchObject({
      id: item.id,
      newerExtraction: true,
    });
    // The machine's own copy of the same item comes back beside it.
    expect(
      itemWithText(relisted, EXTRACT_ITEM_TEXTS.supplierSheet).id,
    ).not.toBe(item.id);
    const validated = await member
      .patch(itemPath(item.id))
      .send({ reviewState: 'validated' });
    expect(validated.status).toBe(200);
    expect(itemSchema.parse(validated.body)).toMatchObject({
      text: correctedText,
      newerExtraction: false,
    });
  });

  it('ITEM-R4: an owner user of the organization, an external participant of the meeting, or a free name is stored', async () => {
    const { started, db, member, itemOf } = await startWithItems();
    const item = itemOf(EXTRACT_ITEM_TEXTS.supplierSheet);
    const outsiderToTheMeetingId = await started.userIdOf('user-test-g5');
    const externalId = await externalParticipantIdOf(
      db,
      EXTRACT_MEETING,
      'Albert Externe',
    );
    const longestName = 'n'.repeat(200);
    const cases = [
      {
        owner: { userId: outsiderToTheMeetingId },
        expected: {
          kind: 'user',
          id: outsiderToTheMeetingId,
          name: 'Kévin Testeur',
        },
      },
      {
        owner: { externalParticipantId: externalId },
        expected: { kind: 'external', id: externalId, name: 'Albert Externe' },
      },
      {
        owner: { name: '  Gaëtan Invité  ' },
        expected: { kind: 'name', name: 'Gaëtan Invité' },
      },
      {
        owner: { name: longestName },
        expected: { kind: 'name', name: longestName },
      },
    ];

    for (const { owner, expected } of cases) {
      const response = await member.patch(itemPath(item.id)).send({ owner });

      expect(response.status, JSON.stringify(owner)).toBe(200);
      expect(itemSchema.parse(response.body).owner).toEqual(expected);
    }
    const row = await itemRowOf(db, item.id);
    expect([row.ownerUserId, row.ownerExternalParticipantId]).toEqual([
      null,
      null,
    ]);
    expect(row.ownerName).toBe(longestName);
  });

  it('ITEM-R4: a user of another organization, an external participant of another meeting, an unknown id, a blank or too long name, a malformed owner answer 422 invalid_owner and change nothing', async () => {
    const { started, db, member, itemOf } = await startWithItems();
    const item = itemOf(EXTRACT_ITEM_TEXTS.supplierSheet);
    const rowBefore = await itemRowOf(db, item.id);
    const otherMeetingExternalId = await externalParticipantIdOf(
      db,
      OPEN_MEETING,
      'Zoé Externe',
    );
    const invalidOwners: readonly unknown[] = [
      { userId: await started.userIdOf('user-test-d1') },
      { externalParticipantId: otherMeetingExternalId },
      { userId: randomUUID() },
      { externalParticipantId: randomUUID() },
      // The id of an external participant given as a user, and the reverse.
      {
        userId: await externalParticipantIdOf(
          db,
          EXTRACT_MEETING,
          'Albert Externe',
        ),
      },
      { externalParticipantId: await started.userIdOf('user-test-g4') },
      { name: '' },
      { name: '    ' },
      { name: 'n'.repeat(201) },
      { name: 'Nom\u0000piégé' },
      {},
      null,
      'Gaëtan Invité',
      42,
      [],
      { userId: 'not-a-uuid' },
      { userId: await started.userIdOf('user-test-g4'), name: 'Gaëtan' },
      { name: 42 },
      { name: 'Gaëtan', extra: true },
    ];

    for (const owner of invalidOwners) {
      const response = await member.patch(itemPath(item.id)).send({
        text: 'Ne doit pas être écrit',
        owner,
      });

      expect(response.status, JSON.stringify(owner)).toBe(422);
      expect(response.body.code, JSON.stringify(owner)).toBe('invalid_owner');
      expect(await itemRowOf(db, item.id), JSON.stringify(owner)).toEqual(
        rowBefore,
      );
    }
  });

  it('ITEM-R5: setting the owner of a default-owner item removes its mark', async () => {
    const { started, member, itemOf } = await startWithItems();
    const item = itemOf(EXTRACT_ITEM_TEXTS.seasonalBrew);
    // The recorded result names no owner: the meeting's owner (g2) by default.
    expect(item.ownerIsDefault).toBe(true);
    const ownerId = await started.userIdOf('user-test-g2');
    expect(item.owner).toMatchObject({ kind: 'user', id: ownerId });

    const response = await member
      .patch(itemPath(item.id))
      .send({ owner: { userId: ownerId } });

    expect(response.status).toBe(200);
    const patched = itemSchema.parse(response.body);
    expect(patched.ownerIsDefault).toBe(false);
    expect(patched.owner).toEqual(item.owner);
  });

  it('ITEM-R6, ITEM-R7: validating removes the marks; rejecting then proposing again works from any state', async () => {
    const { db, member, itemOf } = await startWithItems();
    const item = itemOf(EXTRACT_ITEM_TEXTS.seasonalBrew);
    expect(item.ownerIsDefault).toBe(true);
    await db
      .update(items)
      .set({ newerExtraction: true })
      .where(eq(items.id, item.id));
    const patch = async (reviewState: string) => {
      const response = await member
        .patch(itemPath(item.id))
        .send({ reviewState });
      expect(response.status, reviewState).toBe(200);
      return itemSchema.parse(response.body);
    };

    const rejected = await patch('rejected');
    expect(rejected).toMatchObject({
      reviewState: 'rejected',
      ownerIsDefault: true,
      newerExtraction: true,
    });
    const proposed = await patch('proposed');
    expect(proposed).toMatchObject({
      reviewState: 'proposed',
      ownerIsDefault: true,
      newerExtraction: true,
    });
    const validated = await patch('validated');
    expect(validated).toMatchObject({
      reviewState: 'validated',
      ownerIsDefault: false,
      newerExtraction: false,
    });
    expect((await itemRowOf(db, item.id)).newerExtraction).toBe(false);
    expect(await patch('rejected')).toMatchObject({ reviewState: 'rejected' });
    expect(await patch('validated')).toMatchObject({
      reviewState: 'validated',
    });
    expect(await patch('proposed')).toMatchObject({ reviewState: 'proposed' });
  });

  it('ITEM-R11: a rejected item is still listed with its state', async () => {
    const { meetingId, member, itemOf, listed } = await startWithItems();
    const item = itemOf(EXTRACT_ITEM_TEXTS.recycledLabels);

    const response = await member
      .patch(itemPath(item.id))
      .send({ reviewState: 'rejected' });

    expect(response.status).toBe(200);
    const relisted = await listedItemsOf(member, meetingId);
    expect(relisted).toHaveLength(listed.length);
    expect(
      itemWithText(relisted, EXTRACT_ITEM_TEXTS.recycledLabels).reviewState,
    ).toBe('rejected');
  });

  it("ITEM-R12: two PATCH on the same item both succeed and the second one's fields win; concurrent PATCH of different fields keep both", async () => {
    const { started, meetingId, member, itemOf } = await startWithItems();
    const item = itemOf(EXTRACT_ITEM_TEXTS.supplierSheet);
    const colleague = await started.agentOf('user-test-g4');

    const first = await member
      .patch(itemPath(item.id))
      .send({ text: 'Premier texte', reviewState: 'validated' });
    const second = await colleague
      .patch(itemPath(item.id))
      .send({ text: 'Second texte' });

    expect([first.status, second.status]).toEqual([200, 200]);
    const afterBoth = itemWithText(
      await listedItemsOf(member, meetingId),
      'Second texte',
    );
    expect(afterBoth.id).toBe(item.id);
    // A field of the first request the second did not send stays.
    expect(afterBoth.reviewState).toBe('validated');
    expect(afterBoth.lastEditedBy).toEqual({ name: 'Jeanne Testeur' });

    const ownerId = await started.userIdOf('user-test-g5');
    for (let round = 0; round < 5; round += 1) {
      const text = `Texte concurrent ${round}`;
      const states = ['rejected', 'proposed', 'validated'] as const;
      const reviewState = states[round % states.length];

      const [textResponse, ownerResponse] = await Promise.all([
        member.patch(itemPath(item.id)).send({ text }),
        colleague
          .patch(itemPath(item.id))
          .send({ owner: { userId: ownerId }, reviewState }),
      ]);

      expect([textResponse.status, ownerResponse.status]).toEqual([200, 200]);
      const settled = itemWithText(
        await listedItemsOf(member, meetingId),
        text,
      );
      expect(settled.owner).toMatchObject({ kind: 'user', id: ownerId });
      expect(settled.reviewState).toBe(reviewState);
    }
  });

  it("ITEM-R8: a member changes an action's deadline text, date and status, and null clears the deadline", async () => {
    const { meetingId, member, itemOf } = await startWithItems();
    const item = itemOf(EXTRACT_ITEM_TEXTS.supplierSheet);
    expect(item.type).toBe('action');
    expect(item.actionStatus).toBe('open');

    const response = await member.patch(itemPath(item.id)).send({
      dueText: '  lundi prochain ',
      dueDate: '2026-03-09',
      actionStatus: 'done',
    });

    expect(response.status).toBe(200);
    const patched = itemSchema.parse(response.body);
    expect(patched).toMatchObject({
      dueText: 'lundi prochain',
      dueDate: '2026-03-09',
      actionStatus: 'done',
      // The deadline and the status remove no mark and change no state.
      reviewState: item.reviewState,
      ownerIsDefault: item.ownerIsDefault,
      newerExtraction: item.newerExtraction,
      text: item.text,
      owner: item.owner,
      lastEditedBy: { name: 'Ismaël Testeur' },
    });
    expect(
      itemWithText(await listedItemsOf(member, meetingId), item.text),
    ).toEqual(patched);

    const cleared = await member
      .patch(itemPath(item.id))
      .send({ dueText: null, dueDate: null });

    expect(cleared.status).toBe(200);
    expect(itemSchema.parse(cleared.body)).toMatchObject({
      dueText: null,
      dueDate: null,
      actionStatus: 'done',
    });
    expect(
      itemWithText(await listedItemsOf(member, meetingId), item.text),
    ).toMatchObject({ dueText: null, dueDate: null, actionStatus: 'done' });
  });

  it('ITEM-R8: a deadline or a status on a decision answers 422 not_an_action and changes nothing', async () => {
    const { db, member, itemOf } = await startWithItems();
    const decision = itemOf(EXTRACT_ITEM_TEXTS.recycledLabels);
    expect(decision.type).toBe('decision');
    const rowBefore = await itemRowOf(db, decision.id);
    const bodies: readonly object[] = [
      { dueText: 'avant vendredi' },
      { dueText: null },
      { dueDate: '2026-03-06' },
      { dueDate: null },
      { actionStatus: 'done' },
      { text: 'Texte valide', dueText: 'avant vendredi' },
      { reviewState: 'validated', actionStatus: 'open' },
    ];

    for (const body of bodies) {
      const response = await member.patch(itemPath(decision.id)).send(body);

      expect(response.status, JSON.stringify(body)).toBe(422);
      expect(response.body.code, JSON.stringify(body)).toBe('not_an_action');
      expect(await itemRowOf(db, decision.id), JSON.stringify(body)).toEqual(
        rowBefore,
      );
    }
  });

  it('ITEM-R9: a status other than open, done or dropped, a malformed date or a blank or too long deadline text answers 400 invalid_request', async () => {
    const { db, member, itemOf } = await startWithItems();
    const item = itemOf(EXTRACT_ITEM_TEXTS.supplierSheet);
    const rowBefore = await itemRowOf(db, item.id);
    const invalidBodies: readonly object[] = [
      { actionStatus: 'closed' },
      { actionStatus: null },
      { actionStatus: 42 },
      { dueDate: '2026-02-30' },
      { dueDate: '0000-01-01' },
      { dueDate: '06/03/2026' },
      { dueDate: 20260306 },
      { dueText: 'a\u0000b' },
      { dueText: '' },
      { dueText: '  ' },
      { dueText: 'x'.repeat(201) },
      { dueText: 42 },
    ];

    for (const body of invalidBodies) {
      const response = await member.patch(itemPath(item.id)).send(body);

      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(response.body.code, JSON.stringify(body)).toBe('invalid_request');
    }
    expect(await itemRowOf(db, item.id)).toEqual(rowBefore);

    for (const actionStatus of ['open', 'done', 'dropped'] as const) {
      const response = await member
        .patch(itemPath(item.id))
        .send({ actionStatus });

      expect(response.status, actionStatus).toBe(200);
      expect(itemSchema.parse(response.body).actionStatus).toBe(actionStatus);
    }
    const longest = await member
      .patch(itemPath(item.id))
      .send({ dueText: 'x'.repeat(200) });
    expect(longest.status).toBe(200);
  });
});

describe('the addition of an item by hand', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  const ADDED_TEXT = 'Rincer les fûts avant la mise en bouteille';

  // The extract meeting after its extraction: g3 is a participant (member
  // access) and its transcript has EXTRACT_TURNS.length turns.
  async function startWithItems() {
    const started = await startExtractionApp(resources);
    app = started.app;
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);
    const member = await started.agentOf('user-test-g3');
    await runExtractionAndListItems(member, meetingId);
    const db = started.database.db;
    // Everything a creation could write.
    const tablesOf = async () => ({
      items: await db.select().from(items),
      sources: await db.select().from(itemSources),
    });
    return { started, db, meetingId, member, tablesOf };
  }

  it('ITEM-R10: a member adds an action with its owner, deadline and source turns, and it is listed validated and of human origin', async () => {
    const { started, db, meetingId, member } = await startWithItems();
    const ownerId = await started.userIdOf('user-test-g4');
    const beforeRequest = Date.now();

    const response = await member.post(itemsPath(meetingId)).send({
      type: 'action',
      text: `  ${ADDED_TEXT}  `,
      owner: { userId: ownerId },
      dueText: 'jeudi',
      dueDate: '2026-03-12',
      sourceTurns: [3, 1],
    });

    const afterRequest = Date.now();
    expect(response.status).toBe(201);
    const created = itemSchema.parse(response.body);
    expect(created).toEqual({
      id: created.id,
      type: 'action',
      text: ADDED_TEXT,
      owner: { kind: 'user', id: ownerId, name: 'Jeanne Testeur' },
      ownerIsDefault: false,
      dueText: 'jeudi',
      dueDate: '2026-03-12',
      actionStatus: 'open',
      reviewState: 'validated',
      origin: 'human',
      newerExtraction: false,
      sourceTurns: [1, 3],
      lastEditedBy: { name: 'Ismaël Testeur' },
      lastEditedAt: created.lastEditedAt,
    });
    const editedAt = Date.parse(created.lastEditedAt ?? '');
    expect(editedAt).toBeGreaterThanOrEqual(beforeRequest);
    expect(editedAt).toBeLessThanOrEqual(afterRequest);
    expect(
      itemWithText(await listedItemsOf(member, meetingId), ADDED_TEXT),
    ).toEqual(created);
    const row = await itemRowOf(db, created.id);
    expect(row.touchedByHuman).toBe(true);
    expect(row.lastEditedBy).toBe(await started.userIdOf('user-test-g3'));
  });

  it('ITEM-R10: a decision is added with an external participant or a free name as owner and no source turn', async () => {
    const { db, meetingId, member } = await startWithItems();
    const externalId = await externalParticipantIdOf(
      db,
      EXTRACT_MEETING,
      'Albert Externe',
    );

    const withExternal = await member.post(itemsPath(meetingId)).send({
      type: 'decision',
      text: 'Garder les étiquettes en papier recyclé',
      owner: { externalParticipantId: externalId },
    });
    const withName = await member.post(itemsPath(meetingId)).send({
      type: 'decision',
      text: 'Brasser la saison rousse en avril',
      owner: { name: '  Gaëtan Invité ' },
    });

    expect(withExternal.status).toBe(201);
    expect(itemSchema.parse(withExternal.body)).toMatchObject({
      type: 'decision',
      owner: { kind: 'external', id: externalId, name: 'Albert Externe' },
      actionStatus: null,
      dueText: null,
      dueDate: null,
      sourceTurns: [],
      reviewState: 'validated',
      origin: 'human',
    });
    expect(withName.status).toBe(201);
    expect(itemSchema.parse(withName.body)).toMatchObject({
      type: 'decision',
      owner: { kind: 'name', name: 'Gaëtan Invité' },
      actionStatus: null,
      sourceTurns: [],
    });
    const listed = await listedItemsOf(member, meetingId);
    expect(
      itemWithText(listed, 'Brasser la saison rousse en avril').owner,
    ).toEqual({ kind: 'name', name: 'Gaëtan Invité' });
  });

  it('ITEM-R10: a missing owner or text, an unknown key, a status, a date PostgreSQL rejects, or duplicate, negative or too large source turns answer 400 invalid_request and create nothing', async () => {
    const { member, meetingId, tablesOf } = await startWithItems();
    const before = await tablesOf();
    const valid = {
      type: 'action',
      text: ADDED_TEXT,
      owner: { name: 'Gaëtan Invité' },
    };
    const invalidBodies: readonly object[] = [
      {},
      { type: 'action', text: ADDED_TEXT },
      { type: 'action', owner: valid.owner },
      { text: ADDED_TEXT, owner: valid.owner },
      { ...valid, type: 'note' },
      { ...valid, text: '' },
      { ...valid, text: '   ' },
      { ...valid, text: 'x'.repeat(2001) },
      { ...valid, text: 'a\u0000b' },
      { ...valid, dueText: 'a\u0000b' },
      { ...valid, foo: 'bar' },
      { ...valid, id: randomUUID() },
      { ...valid, origin: 'machine' },
      { ...valid, reviewState: 'proposed' },
      { ...valid, actionStatus: 'open' },
      { ...valid, dueText: '' },
      { ...valid, dueText: 'x'.repeat(201) },
      { ...valid, dueDate: '2026-02-30' },
      { ...valid, sourceTurns: [2147483648] },
      { ...valid, dueDate: '0000-01-01' },
      { ...valid, sourceTurns: [1, 1] },
      { ...valid, sourceTurns: [-1] },
      { ...valid, sourceTurns: [1.5] },
      { ...valid, sourceTurns: ['1'] },
      { ...valid, sourceTurns: 1 },
      { ...valid, sourceTurns: Array.from({ length: 101 }, (_, i) => i) },
    ];

    for (const body of invalidBodies) {
      const response = await member.post(itemsPath(meetingId)).send(body);

      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(response.body.code, JSON.stringify(body)).toBe('invalid_request');
    }
    expect(await tablesOf()).toEqual(before);
  });

  it('ITEM-R4, ITEM-R10: an owner outside the organization or the meeting, or malformed, answers 422 invalid_owner and creates nothing', async () => {
    const { started, db, member, meetingId, tablesOf } = await startWithItems();
    const before = await tablesOf();
    const otherMeetingExternalId = await externalParticipantIdOf(
      db,
      OPEN_MEETING,
      'Zoé Externe',
    );
    const invalidOwners: readonly unknown[] = [
      { userId: await started.userIdOf('user-test-d1') },
      { externalParticipantId: otherMeetingExternalId },
      { userId: randomUUID() },
      { externalParticipantId: randomUUID() },
      { name: '' },
      { name: '    ' },
      { name: 'n'.repeat(201) },
      {},
      null,
      'Gaëtan Invité',
      [],
      { userId: 'not-a-uuid' },
    ];

    for (const owner of invalidOwners) {
      const response = await member
        .post(itemsPath(meetingId))
        .send({ type: 'action', text: ADDED_TEXT, owner });

      expect(response.status, JSON.stringify(owner)).toBe(422);
      expect(response.body.code, JSON.stringify(owner)).toBe('invalid_owner');
    }
    expect(await tablesOf()).toEqual(before);
  });

  it('ITEM-R8, ITEM-R10: a decision added with a deadline answers 422 not_an_action and creates nothing', async () => {
    const { member, meetingId, tablesOf } = await startWithItems();
    const before = await tablesOf();
    const base = {
      type: 'decision',
      text: ADDED_TEXT,
      owner: { name: 'Gaëtan Invité' },
    };

    for (const deadline of [
      { dueText: 'jeudi' },
      { dueText: null },
      { dueDate: '2026-03-12' },
      { dueDate: null },
    ]) {
      const response = await member
        .post(itemsPath(meetingId))
        .send({ ...base, ...deadline });

      expect(response.status, JSON.stringify(deadline)).toBe(422);
      expect(response.body.code, JSON.stringify(deadline)).toBe(
        'not_an_action',
      );
    }
    expect(await tablesOf()).toEqual(before);
  });

  it('ITEM-R10: a source turn that the transcript lacks answers 422 invalid_source_turn and creates nothing', async () => {
    const { member, meetingId, tablesOf } = await startWithItems();
    const before = await tablesOf();
    const turnCount = EXTRACT_TURNS.length;
    const base = {
      type: 'action',
      text: ADDED_TEXT,
      owner: { name: 'Gaëtan Invité' },
    };

    for (const sourceTurns of [[turnCount], [1, turnCount], [99]]) {
      const response = await member
        .post(itemsPath(meetingId))
        .send({ ...base, sourceTurns });

      expect(response.status, JSON.stringify(sourceTurns)).toBe(422);
      expect(response.body.code, JSON.stringify(sourceTurns)).toBe(
        'invalid_source_turn',
      );
    }
    expect(await tablesOf()).toEqual(before);

    const lastTurn = await member
      .post(itemsPath(meetingId))
      .send({ ...base, sourceTurns: [turnCount - 1] });
    expect(lastTurn.status).toBe(201);
    expect(itemSchema.parse(lastTurn.body).sourceTurns).toEqual([
      turnCount - 1,
    ]);
  });

  it('ITEM-R10: an outside recipient, a user without access, an unknown or malformed meeting id get 404 and create nothing', async () => {
    const { started, member, meetingId, tablesOf } = await startWithItems();
    const body = {
      type: 'decision',
      text: ADDED_TEXT,
      owner: { name: 'Gaëtan Invité' },
    };
    // The route exists and a member reaches it: the 404s below are refusals.
    expect((await member.post(itemsPath(meetingId)).send(body)).status).toBe(
      201,
    );
    const before = await tablesOf();
    const unknown = await member.post(itemsPath(randomUUID())).send(body);
    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe('not_found');

    // d2 is outside (the meeting is shared with them), g5 and g1 have no access.
    for (const userSourceId of [
      'user-test-d2',
      'user-test-g5',
      'user-test-g1',
      'user-test-d1',
    ]) {
      const agent = await started.agentOf(userSourceId);

      const refused = await agent.post(itemsPath(meetingId)).send(body);

      expect(refused.status, userSourceId).toBe(404);
      expect(refused.body, userSourceId).toEqual(unknown.body);
      expect(JSON.stringify(refused.body)).not.toContain(ADDED_TEXT);
    }
    for (const malformedId of ['not-a-uuid', '123', 'x'.repeat(40)]) {
      const refused = await member.post(itemsPath(malformedId)).send(body);

      expect(refused.status, malformedId).toBe(404);
      expect(refused.body, malformedId).toEqual(unknown.body);
    }
    expect(await tablesOf()).toEqual(before);
  });
});
