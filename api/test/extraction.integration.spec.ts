import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  extractionRuns,
  itemSources,
  meetings,
  items,
  meetingExternalParticipants,
  recordedExtractions,
} from '../src/db/schema.js';
import {
  insertPendingRun,
  isOneInProgressViolation,
} from '../src/features/extraction/extraction.repository.js';
import {
  EMPTY_MEETING,
  EXTRACT_ITEM_TEXTS,
  EXTRACT_MEETING,
  FLAKY_ITEM_TEXT,
  FLAKY_MEETING,
  OPEN_MEETING,
  extractionsPath,
  itemsPath,
  itemsResponseSchema,
  latestExtractionPath,
  latestRunResponseSchema,
  runResponseSchema,
  startExtractionApp,
  startRun,
  waitForRunToBeRunning,
  waitForRunToFinish,
  type ItemBody,
} from './helpers/extraction-data.js';
import { userIdOfSourceId } from './helpers/session-fixtures.js';
import { createTestResources } from './helpers/test-resources.js';

describe('the extraction API', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  async function start(options: Readonly<{ replayDelayMs?: number }> = {}) {
    const started = await startExtractionApp(resources, options);
    app = started.app;
    return started;
  }

  async function runRowsOf(
    started: Awaited<ReturnType<typeof start>>,
    meetingSourceId: string,
  ) {
    return started.database.db
      .select()
      .from(extractionRuns)
      .where(
        eq(extractionRuns.meetingId, started.meetingIdOf(meetingSourceId)),
      );
  }

  async function itemRowsOf(
    started: Awaited<ReturnType<typeof start>>,
    meetingSourceId: string,
  ) {
    return started.database.db
      .select()
      .from(items)
      .where(eq(items.meetingId, started.meetingIdOf(meetingSourceId)));
  }

  async function listedItemsOf(
    started: Awaited<ReturnType<typeof start>>,
    userSourceId: string,
    meetingSourceId: string,
  ): Promise<ItemBody[]> {
    const agent = await started.agentOf(userSourceId);
    const response = await agent.get(
      itemsPath(started.meetingIdOf(meetingSourceId)),
    );
    expect(response.status).toBe(200);
    return itemsResponseSchema.parse(response.body).items;
  }

  function itemOfText(listed: readonly ItemBody[], text: string): ItemBody {
    const found = listed.find((item) => item.text === text);
    if (found === undefined) {
      throw new Error(`no item has the text ${text}`);
    }
    return found;
  }

  it('EXT-R1: a member starts a run: 202 and a pending run of the right shape', async () => {
    const started = await start();
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);

    const response = await startRun(participant, meetingId);

    expect(response.status).toBe(202);
    const { run } = runResponseSchema.parse(response.body);
    expect(run).toMatchObject({
      status: 'pending',
      attempt: 1,
      extractor: 'replay',
      errorCode: null,
      actionCount: 0,
      decisionCount: 0,
      droppedItems: 0,
      inputTokens: null,
      outputTokens: null,
      startedAt: null,
      finishedAt: null,
    });
    expect(new Date(run.createdAt).toISOString()).toBe(run.createdAt);
    const rows = await runRowsOf(started, EXTRACT_MEETING);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.requestedBy).toBe(await started.userIdOf('user-test-g3'));
    await waitForRunToFinish(participant, meetingId);
  });

  it('EXT-R1: an outside recipient, a user without access, an unknown and a malformed identifier get the same 404 and create nothing', async () => {
    const started = await start();
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);
    const unknownAnswer = await (
      await started.agentOf('user-test-g3')
    ).post(extractionsPath(randomUUID()));
    expect(unknownAnswer.status).toBe(404);
    expect(unknownAnswer.body.code).toBe('not_found');

    for (const userSourceId of [
      'user-test-d2',
      'user-test-g5',
      'user-test-g1',
    ]) {
      const agent = await started.agentOf(userSourceId);
      const refused = await startRun(agent, meetingId);
      expect(refused.status, userSourceId).toBe(404);
      expect(refused.body, userSourceId).toEqual(unknownAnswer.body);
    }
    const malformed = await (
      await started.agentOf('user-test-g3')
    ).post(extractionsPath('not-a-uuid'));
    expect(malformed.status).toBe(404);
    expect(malformed.body).toEqual(unknownAnswer.body);
    expect(await started.database.db.select().from(extractionRuns)).toEqual([]);

    // The route exists: a member is not refused.
    const participant = await started.agentOf('user-test-g3');
    expect((await startRun(participant, meetingId)).status).toBe(202);
    await waitForRunToFinish(participant, meetingId);
  });

  it('EXT-R2: a second POST while a run is pending or running answers 409 and creates nothing', async () => {
    const started = await start({ replayDelayMs: 1500 });
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);
    const first = await startRun(participant, meetingId);
    expect(first.status).toBe(202);

    const second = await startRun(participant, meetingId);

    expect(second.status).toBe(409);
    expect(second.body).toMatchObject({
      status: 409,
      code: 'extraction_in_progress',
      type: 'urn:snitch:problem:extraction_in_progress',
    });
    expect(await runRowsOf(started, EXTRACT_MEETING)).toHaveLength(1);
    await waitForRunToBeRunning(participant, meetingId);
    const whileRunning = await startRun(participant, meetingId);
    expect(whileRunning.status).toBe(409);
    expect(whileRunning.body.code).toBe('extraction_in_progress');
    expect(await runRowsOf(started, EXTRACT_MEETING)).toHaveLength(1);
    await waitForRunToFinish(participant, meetingId);
  });

  it('EXT-R2: two POSTs sent at the same time create one run: one answers 202, the other 409', async () => {
    const started = await start({ replayDelayMs: 1500 });
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);

    const answers = await Promise.all([
      startRun(participant, meetingId),
      startRun(participant, meetingId),
    ]);

    const statuses = answers
      .map((answer) => answer.status)
      .sort((first, second) => first - second);
    expect(statuses).toEqual([202, 409]);
    const refused = answers.find((answer) => answer.status === 409);
    expect(refused?.body.code).toBe('extraction_in_progress');
    expect(await runRowsOf(started, EXTRACT_MEETING)).toHaveLength(1);
    await waitForRunToFinish(participant, meetingId);
  });

  it('EXT-R2: the database refuses a second run in progress for a meeting, and the refusal is recognized', async () => {
    const started = await start();
    const db = started.database.db;
    const [meeting] = await db
      .select()
      .from(meetings)
      .where(eq(meetings.sourceId, EXTRACT_MEETING));
    if (meeting === undefined) {
      throw new Error('the extract meeting was not loaded');
    }
    const newRun = {
      organizationId: meeting.organizationId,
      meetingId: meeting.id,
      attempt: 1,
      extractor: 'replay',
      model: null,
      promptVersion: 'two-at-once',
      inputFingerprint: 'two-at-once',
      requestedBy: await started.userIdOf('user-test-g3'),
    } as const;
    await insertPendingRun(db, newRun);

    const refusal = await insertPendingRun(db, {
      ...newRun,
      attempt: 2,
    }).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(Error);
    expect(isOneInProgressViolation(refusal)).toBe(true);
    expect(isOneInProgressViolation(new Error('another failure'))).toBe(false);
    expect(await runRowsOf(started, EXTRACT_MEETING)).toHaveLength(1);
  });

  it('EXT-R3: after a done run made from the same inputs, POST answers 200 with that run and creates nothing', async () => {
    const started = await start();
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);
    const created = runResponseSchema.parse(
      (await startRun(participant, meetingId)).body,
    ).run;
    const finished = await waitForRunToFinish(participant, meetingId);
    expect(finished.status).toBe('done');

    const again = await startRun(participant, meetingId);

    expect(again.status).toBe(200);
    const reused = runResponseSchema.parse(again.body).run;
    expect(reused.id).toBe(created.id);
    expect(reused).toMatchObject({
      status: 'done',
      actionCount: 4,
      decisionCount: 1,
      droppedItems: 2,
    });
    expect(await runRowsOf(started, EXTRACT_MEETING)).toHaveLength(1);
  });

  it('EXT-R4, EXT-R8: a meeting with no recorded result fails with no_recorded_result and no item, and the next POST creates attempt 2', async () => {
    const started = await start();
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(OPEN_MEETING);
    expect((await startRun(participant, meetingId)).status).toBe(202);

    const failed = await waitForRunToFinish(participant, meetingId);

    expect(failed).toMatchObject({
      status: 'failed',
      attempt: 1,
      errorCode: 'no_recorded_result',
      actionCount: 0,
      decisionCount: 0,
    });
    expect(await itemRowsOf(started, OPEN_MEETING)).toEqual([]);
    const retry = await startRun(participant, meetingId);
    expect(retry.status).toBe(202);
    expect(runResponseSchema.parse(retry.body).run).toMatchObject({
      status: 'pending',
      attempt: 2,
    });
    await waitForRunToFinish(participant, meetingId);
  });

  it('EXT-R5: a run goes from pending to running to done and records when it started and finished', async () => {
    const started = await start({ replayDelayMs: 600 });
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);

    const response = await startRun(participant, meetingId);
    expect(runResponseSchema.parse(response.body).run.status).toBe('pending');
    const running = await waitForRunToBeRunning(participant, meetingId);
    expect(running.startedAt).not.toBeNull();
    expect(running.finishedAt).toBeNull();
    const done = await waitForRunToFinish(participant, meetingId);

    expect(done.status).toBe('done');
    const createdAt = new Date(done.createdAt).getTime();
    const startedAt = new Date(done.startedAt ?? 'missing').getTime();
    const finishedAt = new Date(done.finishedAt ?? 'missing').getTime();
    expect(createdAt).toBeLessThanOrEqual(startedAt);
    expect(startedAt).toBeLessThanOrEqual(finishedAt);
  });

  it('EXT-R6: while a run is running, a request sent after it started is answered before it ends', async () => {
    const started = await start({ replayDelayMs: 2000 });
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);
    expect((await startRun(participant, meetingId)).status).toBe(202);
    await waitForRunToBeRunning(participant, meetingId);

    const detail = await participant.get(`/api/meetings/${meetingId}`);
    const latest = await participant.get(latestExtractionPath(meetingId));

    expect(detail.status).toBe(200);
    expect(latest.status).toBe(200);
    expect(latestRunResponseSchema.parse(latest.body).run?.status).toBe(
      'running',
    );
    expect((await waitForRunToFinish(participant, meetingId)).status).toBe(
      'done',
    );
  });

  it('EXT-R7: the replay extractor answers after REPLAY_DELAY_MS', async () => {
    const started = await start({ replayDelayMs: 1000 });
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);
    expect((await startRun(participant, meetingId)).status).toBe(202);

    const done = await waitForRunToFinish(participant, meetingId);

    expect(done.status).toBe('done');
    const elapsedMs =
      new Date(done.finishedAt ?? 'missing').getTime() -
      new Date(done.startedAt ?? 'missing').getTime();
    expect(elapsedMs).toBeGreaterThanOrEqual(950);
  });

  it('EXT-R9: a result marked failFirstAttempt fails the first run with simulated_failure and the next one succeeds', async () => {
    const started = await start();
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(FLAKY_MEETING);
    expect((await startRun(participant, meetingId)).status).toBe(202);

    const failed = await waitForRunToFinish(participant, meetingId);

    expect(failed).toMatchObject({
      status: 'failed',
      attempt: 1,
      errorCode: 'simulated_failure',
    });
    expect(await itemRowsOf(started, FLAKY_MEETING)).toEqual([]);
    const retry = await startRun(participant, meetingId);
    expect(retry.status).toBe(202);
    const done = await waitForRunToFinish(participant, meetingId);
    expect(done).toMatchObject({
      status: 'done',
      attempt: 2,
      errorCode: null,
      actionCount: 1,
      decisionCount: 0,
    });
    const listed = await listedItemsOf(started, 'user-test-g3', FLAKY_MEETING);
    expect(listed.map((item) => item.text)).toEqual([FLAKY_ITEM_TEXT]);
  });

  it('EXT-R10: an output that does not match the format fails the run with invalid_output and creates no item', async () => {
    const started = await start();
    await started.database.db
      .update(recordedExtractions)
      .set({ payload: { formatVersion: 1, items: [{ type: 'task' }] } })
      .where(
        eq(recordedExtractions.meetingId, started.meetingIdOf(EMPTY_MEETING)),
      );
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(EMPTY_MEETING);
    expect((await startRun(participant, meetingId)).status).toBe(202);

    const failed = await waitForRunToFinish(participant, meetingId);

    expect(failed).toMatchObject({
      status: 'failed',
      errorCode: 'invalid_output',
      actionCount: 0,
      decisionCount: 0,
    });
    expect(await itemRowsOf(started, EMPTY_MEETING)).toEqual([]);
  });

  it('EXT-R11, EXT-R12, EXT-R13, EXT-R14: a done run writes the planned items with their owners and records the dropped ones', async () => {
    const started = await start();
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);
    expect((await startRun(participant, meetingId)).status).toBe(202);

    const done = await waitForRunToFinish(participant, meetingId);

    expect(done).toMatchObject({
      status: 'done',
      droppedItems: 2,
      actionCount: 4,
      decisionCount: 1,
    });
    const listed = await listedItemsOf(
      started,
      'user-test-g3',
      EXTRACT_MEETING,
    );
    expect(listed).toHaveLength(5);
    expect(listed.map((item) => item.text)).not.toContain(
      EXTRACT_ITEM_TEXTS.unknownTurn,
    );
    expect(listed.map((item) => item.text)).not.toContain(
      EXTRACT_ITEM_TEXTS.noTurn,
    );
    for (const item of listed) {
      expect(item.reviewState, item.text).toBe('proposed');
      expect(item.origin, item.text).toBe('machine');
      expect(item.newerExtraction, item.text).toBe(false);
      expect(item.actionStatus, item.text).toBe(
        item.type === 'action' ? 'open' : null,
      );
    }

    expect(itemOfText(listed, EXTRACT_ITEM_TEXTS.supplierSheet)).toMatchObject({
      type: 'action',
      owner: {
        kind: 'user',
        id: await started.userIdOf('user-test-g3'),
        name: 'Ismaël Testeur',
      },
      ownerIsDefault: false,
    });
    expect(itemOfText(listed, EXTRACT_ITEM_TEXTS.seasonalBrew)).toMatchObject({
      type: 'action',
      owner: {
        kind: 'user',
        id: await started.userIdOf('user-test-g2'),
        name: 'Hugo Testeur',
      },
      ownerIsDefault: true,
    });
    const zoeRows = await started.database.db
      .select()
      .from(meetingExternalParticipants)
      .where(
        and(
          eq(meetingExternalParticipants.name, 'Zoé Externe'),
          eq(
            meetingExternalParticipants.meetingId,
            started.meetingIdOf(EXTRACT_MEETING),
          ),
        ),
      );
    expect(zoeRows).toHaveLength(1);
    const recycledLabels = itemOfText(
      listed,
      EXTRACT_ITEM_TEXTS.recycledLabels,
    );
    expect(recycledLabels).toMatchObject({
      type: 'decision',
      owner: { kind: 'external', id: zoeRows[0]?.id, name: 'Zoé Externe' },
      ownerIsDefault: false,
      dueText: null,
      dueDate: null,
    });
    const tankRound = itemOfText(listed, EXTRACT_ITEM_TEXTS.tankRound);
    expect(tankRound.owner).toEqual({ kind: 'name', name: 'Speaker 1' });
    expect(itemOfText(listed, EXTRACT_ITEM_TEXTS.forgedFields).owner).toEqual({
      kind: 'name',
      name: 'Jeanne',
    });
  });

  it('EXT-R15: a run with no item ends done with zero actions and zero decisions', async () => {
    const started = await start();
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(EMPTY_MEETING);
    expect((await startRun(participant, meetingId)).status).toBe(202);

    const done = await waitForRunToFinish(participant, meetingId);

    expect(done).toMatchObject({
      status: 'done',
      errorCode: null,
      actionCount: 0,
      decisionCount: 0,
      droppedItems: 0,
    });
    expect(await listedItemsOf(started, 'user-test-g3', EMPTY_MEETING)).toEqual(
      [],
    );
  });

  it('EXT-R16: a new done run replaces the untouched items and keeps, marked, the ones a human created or changed', async () => {
    const started = await start();
    const db = started.database.db;
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);
    expect((await startRun(participant, meetingId)).status).toBe(202);
    const firstRun = await waitForRunToFinish(participant, meetingId);
    expect(firstRun.status).toBe('done');
    const firstRows = await itemRowsOf(started, EXTRACT_MEETING);
    expect(firstRows).toHaveLength(5);
    const touchedBefore = firstRows.find(
      (row) => row.text === EXTRACT_ITEM_TEXTS.supplierSheet,
    );
    if (touchedBefore === undefined) {
      throw new Error('the first run did not write the item to touch');
    }
    const untouchedIds = firstRows
      .filter((row) => row.id !== touchedBefore.id)
      .map((row) => row.id);
    await db
      .update(items)
      .set({ touchedByHuman: true, text: 'Texte corrigé par une personne' })
      .where(eq(items.id, touchedBefore.id));
    const [humanItem] = await db
      .insert(items)
      .values({
        organizationId: touchedBefore.organizationId,
        meetingId,
        type: 'action',
        text: 'Action ajoutée à la main',
        ownerName: 'Personne Testeuse',
        actionStatus: 'open',
        reviewState: 'validated',
        origin: 'human',
        touchedByHuman: true,
      })
      .returning();
    if (humanItem === undefined) {
      throw new Error('the human item was not inserted');
    }
    await db
      .update(extractionRuns)
      .set({ inputFingerprint: 'stale' })
      .where(eq(extractionRuns.meetingId, meetingId));
    const touchedSnapshot = (await itemRowsOf(started, EXTRACT_MEETING)).find(
      (row) => row.id === touchedBefore.id,
    );

    const second = await startRun(participant, meetingId);
    expect(second.status).toBe(202);
    expect(runResponseSchema.parse(second.body).run.attempt).toBe(1);
    const secondRun = await waitForRunToFinish(participant, meetingId);

    expect(secondRun.status).toBe('done');
    expect(secondRun.id).not.toBe(firstRun.id);
    const rowsAfter = await itemRowsOf(started, EXTRACT_MEETING);
    const idsAfter = rowsAfter.map((row) => row.id);
    for (const oldId of untouchedIds) {
      expect(idsAfter).not.toContain(oldId);
    }
    expect(
      rowsAfter.filter((row) => row.extractionRunId === secondRun.id),
    ).toHaveLength(5);
    expect(
      rowsAfter
        .filter((row) => row.extractionRunId === secondRun.id)
        .every((row) => !row.newerExtraction && !row.touchedByHuman),
    ).toBe(true);
    expect(rowsAfter.find((row) => row.id === touchedBefore.id)).toEqual({
      ...touchedSnapshot,
      newerExtraction: true,
    });
    expect(rowsAfter.find((row) => row.id === humanItem.id)).toEqual({
      ...humanItem,
      newerExtraction: true,
    });
    expect(rowsAfter).toHaveLength(7);

    const sourceRows = await db
      .select()
      .from(itemSources)
      .where(eq(itemSources.meetingId, meetingId));
    for (const source of sourceRows) {
      expect(idsAfter).toContain(source.itemId);
    }
    for (const oldId of untouchedIds) {
      expect(sourceRows.map((source) => source.itemId)).not.toContain(oldId);
    }
    expect(
      sourceRows
        .filter((source) => source.itemId === touchedBefore.id)
        .map((source) => source.turnIndex)
        .sort((first, second) => first - second),
    ).toEqual([1, 2]);
  });

  it('EXT-R5: a pending run left without a job (process stopped before the job was sent) is executed when the API starts', async () => {
    let leftRunId = '';
    const started = await startExtractionApp(resources, {
      beforeStart: async (db) => {
        const [meeting] = await db
          .select()
          .from(meetings)
          .where(eq(meetings.sourceId, EXTRACT_MEETING));
        if (meeting === undefined) {
          throw new Error('the extract meeting was not loaded');
        }
        const [leftRun] = await db
          .insert(extractionRuns)
          .values({
            organizationId: meeting.organizationId,
            meetingId: meeting.id,
            status: 'pending',
            attempt: 1,
            extractor: 'replay',
            model: null,
            promptVersion: 'left-without-a-job',
            inputFingerprint: 'left-without-a-job',
            requestedBy: await userIdOfSourceId(db, 'user-test-g3'),
          })
          .returning();
        if (leftRun === undefined) {
          throw new Error('the pending run was not inserted');
        }
        leftRunId = leftRun.id;
      },
    });
    app = started.app;
    const participant = await started.agentOf('user-test-g3');

    const finished = await waitForRunToFinish(
      participant,
      started.meetingIdOf(EXTRACT_MEETING),
    );

    expect(finished.id).toBe(leftRunId);
    expect(finished).toMatchObject({
      status: 'done',
      actionCount: 4,
      decisionCount: 1,
    });
    expect(await itemRowsOf(started, EXTRACT_MEETING)).toHaveLength(5);
  }, 20_000);

  it('EXT-R5: a run left running by a stopped process is failed with internal_error when the API starts, and the next POST creates attempt 2', async () => {
    let leftRunId = '';
    const started = await startExtractionApp(resources, {
      beforeStart: async (db) => {
        const [meeting] = await db
          .select()
          .from(meetings)
          .where(eq(meetings.sourceId, EXTRACT_MEETING));
        if (meeting === undefined) {
          throw new Error('the extract meeting was not loaded');
        }
        const [leftRun] = await db
          .insert(extractionRuns)
          .values({
            organizationId: meeting.organizationId,
            meetingId: meeting.id,
            status: 'running',
            attempt: 1,
            extractor: 'replay',
            model: null,
            promptVersion: 'left-running',
            inputFingerprint: 'left-running',
            requestedBy: await userIdOfSourceId(db, 'user-test-g3'),
            startedAt: new Date(),
          })
          .returning();
        if (leftRun === undefined) {
          throw new Error('the running run was not inserted');
        }
        leftRunId = leftRun.id;
      },
    });
    app = started.app;
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);

    const latest = await participant.get(latestExtractionPath(meetingId));

    expect(latest.status).toBe(200);
    const { run: failedRun } = latestRunResponseSchema.parse(latest.body);
    expect(failedRun).toMatchObject({
      id: leftRunId,
      status: 'failed',
      errorCode: 'internal_error',
      actionCount: 0,
      decisionCount: 0,
    });
    expect(failedRun?.finishedAt).not.toBeNull();
    expect(await itemRowsOf(started, EXTRACT_MEETING)).toEqual([]);

    const retried = await startRun(participant, meetingId);

    expect(retried.status).toBe(202);
    expect(runResponseSchema.parse(retried.body).run.attempt).toBe(2);
    await waitForRunToFinish(participant, meetingId);
  }, 20_000);

  it('EXT-R16: an item a human created is kept even when touched_by_human is false', async () => {
    const started = await start();
    const db = started.database.db;
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);
    expect((await startRun(participant, meetingId)).status).toBe(202);
    const firstRun = await waitForRunToFinish(participant, meetingId);
    expect(firstRun.status).toBe('done');
    const [anyItem] = await itemRowsOf(started, EXTRACT_MEETING);
    if (anyItem === undefined) {
      throw new Error('the first run wrote no item');
    }
    const [humanItem] = await db
      .insert(items)
      .values({
        organizationId: anyItem.organizationId,
        meetingId,
        type: 'decision',
        text: 'Décision ajoutée à la main',
        ownerName: 'Personne Test',
        reviewState: 'proposed',
        origin: 'human',
        touchedByHuman: false,
      })
      .returning();
    if (humanItem === undefined) {
      throw new Error('the human item was not inserted');
    }
    await db
      .update(extractionRuns)
      .set({ inputFingerprint: 'stale' })
      .where(eq(extractionRuns.meetingId, meetingId));

    expect((await startRun(participant, meetingId)).status).toBe(202);
    const secondRun = await waitForRunToFinish(participant, meetingId);

    expect(secondRun.status).toBe('done');
    expect(secondRun.id).not.toBe(firstRun.id);
    const rowsAfter = await itemRowsOf(started, EXTRACT_MEETING);
    expect(rowsAfter.find((row) => row.id === humanItem.id)).toEqual({
      ...humanItem,
      newerExtraction: true,
    });
  });

  it('EXT-R17: GET latest answers null, then the latest run, to members, and 404 to the others', async () => {
    const started = await start();
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(OPEN_MEETING);
    const before = await participant.get(latestExtractionPath(meetingId));
    expect(before.status).toBe(200);
    expect(before.body).toEqual({ run: null });

    expect((await startRun(participant, meetingId)).status).toBe(202);
    await waitForRunToFinish(participant, meetingId);
    const secondStart = await startRun(participant, meetingId);
    expect(secondStart.status).toBe(202);
    const secondRun = runResponseSchema.parse(secondStart.body).run;
    await waitForRunToFinish(participant, meetingId);

    const latest = await participant.get(latestExtractionPath(meetingId));
    expect(latest.status).toBe(200);
    expect(latestRunResponseSchema.parse(latest.body).run).toMatchObject({
      id: secondRun.id,
      attempt: 2,
      status: 'failed',
    });
    const unknownBody = await started.unknownMeetingBodyFor(
      'user-test-g3',
      latestExtractionPath,
    );
    for (const userSourceId of ['user-test-d2', 'user-test-g5']) {
      const agent = await started.agentOf(userSourceId);
      const refused = await agent.get(latestExtractionPath(meetingId));
      expect(refused.status, userSourceId).toBe(404);
      expect(refused.body, userSourceId).toEqual(unknownBody);
    }
  });

  it('EXT-R18: GET items answers the items with owner, due date and source turns to members, and 404 to outside and no access', async () => {
    const started = await start();
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);
    expect((await startRun(participant, meetingId)).status).toBe(202);
    await waitForRunToFinish(participant, meetingId);

    const listed = await listedItemsOf(
      started,
      'user-test-g3',
      EXTRACT_MEETING,
    );

    expect(listed).toHaveLength(5);
    const supplierSheet = itemOfText(listed, EXTRACT_ITEM_TEXTS.supplierSheet);
    expect(supplierSheet).toMatchObject({
      dueText: 'vendredi',
      dueDate: '2026-03-06',
      sourceTurns: [1, 2],
      lastEditedBy: null,
      lastEditedAt: null,
    });
    expect(
      itemOfText(listed, EXTRACT_ITEM_TEXTS.seasonalBrew).sourceTurns,
    ).toEqual([3]);
    const unknownBody = await started.unknownMeetingBodyFor(
      'user-test-g3',
      itemsPath,
    );
    for (const userSourceId of ['user-test-d2', 'user-test-g5']) {
      const agent = await started.agentOf(userSourceId);
      const refused = await agent.get(itemsPath(meetingId));
      expect(refused.status, userSourceId).toBe(404);
      expect(refused.body, userSourceId).toEqual(unknownBody);
    }
  });
});
