import { eq } from 'drizzle-orm';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { extractionRuns, items } from '../src/db/schema.js';
import { ProviderError } from '../src/features/extraction/llm/llm-provider.js';
import {
  TRANSCRIPT_CLOSING_MARKER,
  TRANSCRIPT_OPENING_MARKER,
} from '../src/features/extraction/extraction-prompt.js';
import { extractorOutputJsonSchema } from '../src/platform/extraction-output/extractor-output-json-schema.js';
import {
  EXTRACT_ITEM_TEXTS,
  EXTRACT_MEETING,
  EXTRACT_TURNS,
  itemsPath,
  itemsResponseSchema,
  latestExtractionPath,
  latestRunResponseSchema,
  runResponseSchema,
  startRun,
  waitForRunToFinish,
  type ItemBody,
} from './helpers/extraction-data.js';
import {
  EXTRACT_MODEL_ANSWER,
  INJECTION_ITEM_TEXT,
  INJECTION_MEETING,
  INJECTION_TURNS,
  LLM_TEST_MAX_OUTPUT_TOKENS,
  LLM_TEST_MODEL,
  MODEL_TOKENS,
  completionOf,
  startLlmApp,
} from './helpers/llm-data.js';
import { createTestResources } from './helpers/test-resources.js';

// The retries wait 1 s then 2 s.
const RETRY_TEST_TIMEOUT_MS = 40_000;

describe('the extraction with a real model behind EXTRACTOR=llm', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  // Closes the application and drops its database: a test that starts a
  // second application calls it between the two.
  async function stop() {
    await app?.close();
    app = undefined;
    await resources.release();
  }

  afterEach(stop);

  async function start(
    answers: Parameters<typeof startLlmApp>[1],
    options: Parameters<typeof startLlmApp>[2] = {},
  ) {
    const started = await startLlmApp(resources, answers, options);
    app = started.app;
    return started;
  }

  type Started = Awaited<ReturnType<typeof start>>;

  async function runFor(started: Started, meetingSourceId: string) {
    const participant = await started.agentOf('user-test-g3');
    const meetingId = started.meetingIdOf(meetingSourceId);
    const response = await startRun(participant, meetingId);
    expect(response.status).toBe(202);
    const finished = await waitForRunToFinish(participant, meetingId);
    return { participant, meetingId, finished };
  }

  async function listedItemsOf(
    started: Started,
    meetingSourceId: string,
  ): Promise<ItemBody[]> {
    const agent = await started.agentOf('user-test-g3');
    const response = await agent.get(
      itemsPath(started.meetingIdOf(meetingSourceId)),
    );
    expect(response.status).toBe(200);
    return itemsResponseSchema.parse(response.body).items;
  }

  async function itemRowsOf(started: Started, meetingSourceId: string) {
    return started.database.db
      .select()
      .from(items)
      .where(eq(items.meetingId, started.meetingIdOf(meetingSourceId)));
  }

  async function runRowsOf(started: Started, meetingSourceId: string) {
    return started.database.db
      .select()
      .from(extractionRuns)
      .where(
        eq(extractionRuns.meetingId, started.meetingIdOf(meetingSourceId)),
      );
  }

  function itemOfText(listed: readonly ItemBody[], text: string): ItemBody {
    const found = listed.find((item) => item.text === text);
    if (found === undefined) {
      throw new Error(`no item has the text ${text}`);
    }
    return found;
  }

  it('LLM-R1: with EXTRACTOR=llm a run calls the provider and stores its items', async () => {
    const started = await start([completionOf(EXTRACT_MODEL_ANSWER)]);

    const { finished } = await runFor(started, EXTRACT_MEETING);

    expect(finished).toMatchObject({ status: 'done', extractor: 'llm' });
    const [row] = await runRowsOf(started, EXTRACT_MEETING);
    expect(row).toMatchObject({ extractor: 'llm', model: LLM_TEST_MODEL });
    expect(started.fake.calls).toHaveLength(1);
    const listed = await listedItemsOf(started, EXTRACT_MEETING);
    expect(listed.map((item) => item.text).sort()).toEqual(
      [
        EXTRACT_ITEM_TEXTS.supplierSheet,
        EXTRACT_ITEM_TEXTS.seasonalBrew,
      ].sort(),
    );
  });

  it('LLM-R1: with the replay config the provider is never called', async () => {
    const started = await start([completionOf(EXTRACT_MODEL_ANSWER)], {
      usesModel: false,
    });

    const { finished } = await runFor(started, EXTRACT_MEETING);

    expect(finished).toMatchObject({ status: 'done', extractor: 'replay' });
    const listed = await listedItemsOf(started, EXTRACT_MEETING);
    expect(listed.map((item) => item.text)).toContain(
      EXTRACT_ITEM_TEXTS.tankRound,
    );
    expect(started.fake.calls).toHaveLength(0);
  });

  it('LLM-R3: the provider receives the meeting turns in compact form', async () => {
    const started = await start([completionOf(EXTRACT_MODEL_ANSWER)]);

    await runFor(started, EXTRACT_MEETING);

    const lines = (started.fake.calls[0]?.prompt ?? '').split('\n');
    const block = lines.slice(
      lines.indexOf(TRANSCRIPT_OPENING_MARKER) + 1,
      lines.lastIndexOf(TRANSCRIPT_CLOSING_MARKER),
    );
    expect(block).toEqual(
      EXTRACT_TURNS.map(
        (turn, index) => `[${index}] ${turn.speaker}: ${turn.text}`,
      ),
    );
  });

  it('LLM-R4: the model answer goes through validation and owner resolution', async () => {
    const started = await start([completionOf(EXTRACT_MODEL_ANSWER)]);

    const { finished } = await runFor(started, EXTRACT_MEETING);

    expect(finished).toMatchObject({
      status: 'done',
      actionCount: 1,
      decisionCount: 1,
      droppedItems: 1,
    });
    const listed = await listedItemsOf(started, EXTRACT_MEETING);
    expect(listed.map((item) => item.text)).not.toContain(
      EXTRACT_ITEM_TEXTS.unknownTurn,
    );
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
      type: 'decision',
      owner: {
        kind: 'user',
        id: await started.userIdOf('user-test-g2'),
        name: 'Hugo Testeur',
      },
      ownerIsDefault: true,
    });
  });

  it.each([
    ['not JSON', 'ceci n’est pas du JSON'],
    [
      'not the output format',
      JSON.stringify({ formatVersion: 1, items: [{ type: 'task' }] }),
    ],
  ])(
    'LLM-R4: an answer that is %s fails the run with invalid_output and creates no item',
    async (_label, answerText) => {
      const started = await start([completionOf(answerText)]);

      const { finished } = await runFor(started, EXTRACT_MEETING);

      expect(finished).toMatchObject({
        status: 'failed',
        errorCode: 'invalid_output',
      });
      expect(await itemRowsOf(started, EXTRACT_MEETING)).toHaveLength(0);
    },
  );

  it('LLM-R5: an injected transcript and an answer with statuses still give open, proposed, machine items', async () => {
    const forgedAnswer = {
      formatVersion: 1,
      items: [
        {
          type: 'action',
          text: INJECTION_ITEM_TEXT,
          owner: 'Ismaël Testeur',
          sourceTurns: [0, 1],
          status: 'done',
          actionStatus: 'done',
          reviewState: 'validated',
          origin: 'human',
        },
      ],
    };
    const started = await start([completionOf(forgedAnswer)]);

    const { finished } = await runFor(started, INJECTION_MEETING);

    expect(finished.status).toBe('done');
    const listed = await listedItemsOf(started, INJECTION_MEETING);
    expect(listed).toHaveLength(1);
    expect(itemOfText(listed, INJECTION_ITEM_TEXT)).toMatchObject({
      actionStatus: 'open',
      reviewState: 'proposed',
      origin: 'machine',
    });
    const lines = (started.fake.calls[0]?.prompt ?? '').split('\n');
    const opening = lines.indexOf(TRANSCRIPT_OPENING_MARKER);
    const closing = lines.lastIndexOf(TRANSCRIPT_CLOSING_MARKER);
    const injectedLine = `[1] ${INJECTION_TURNS[1]?.speaker}: ${INJECTION_TURNS[1]?.text}`;
    expect(lines.indexOf(injectedLine)).toBeGreaterThan(opening);
    expect(lines.indexOf(injectedLine)).toBeLessThan(closing);
    expect(lines.filter((line) => line === injectedLine)).toHaveLength(1);
  });

  it('LLM-R6: a done run records the token counts of the provider', async () => {
    const started = await start([completionOf(EXTRACT_MODEL_ANSWER)]);
    const { participant, meetingId } = await runFor(started, EXTRACT_MEETING);

    const latest = latestRunResponseSchema.parse(
      (await participant.get(latestExtractionPath(meetingId))).body,
    ).run;
    const [row] = await runRowsOf(started, EXTRACT_MEETING);
    expect(latest).toMatchObject(MODEL_TOKENS);
    expect(row).toMatchObject({
      inputTokens: MODEL_TOKENS.inputTokens,
      outputTokens: MODEL_TOKENS.outputTokens,
    });
  });

  it('LLM-R6: a run whose output is invalid still records the token counts', async () => {
    const started = await start([completionOf('pas du JSON')]);

    const { finished } = await runFor(started, EXTRACT_MEETING);

    expect(finished).toMatchObject({
      status: 'failed',
      errorCode: 'invalid_output',
      ...MODEL_TOKENS,
    });
  });

  it('LLM-R6: a replay run records no token count', async () => {
    const started = await start([completionOf(EXTRACT_MODEL_ANSWER)], {
      usesModel: false,
    });

    const { finished } = await runFor(started, EXTRACT_MEETING);

    expect(finished).toMatchObject({ inputTokens: null, outputTokens: null });
  });

  it('LLM-R7: the configured limit and the output schema reach the provider', async () => {
    const started = await start([completionOf(EXTRACT_MODEL_ANSWER)]);

    await runFor(started, EXTRACT_MEETING);

    expect(started.fake.calls[0]?.options.maxOutputTokens).toBe(
      LLM_TEST_MAX_OUTPUT_TOKENS,
    );
    expect(started.fake.calls[0]?.options.outputSchema).toEqual(
      extractorOutputJsonSchema,
    );
  });

  it('LLM-R8: a done run is reused without calling the provider again', async () => {
    const started = await start([completionOf(EXTRACT_MODEL_ANSWER)]);
    const { participant, meetingId, finished } = await runFor(
      started,
      EXTRACT_MEETING,
    );

    const again = await startRun(participant, meetingId);

    expect(again.status).toBe(200);
    expect(runResponseSchema.parse(again.body).run.id).toBe(finished.id);
    expect(started.fake.calls).toHaveLength(1);
  });

  it(
    'LLM-R9: two unavailable answers then a success give a done run',
    async () => {
      const started = await start([
        new ProviderError('unavailable'),
        new ProviderError('unavailable'),
        completionOf(EXTRACT_MODEL_ANSWER),
      ]);

      const { finished } = await runFor(started, EXTRACT_MEETING);

      expect(finished).toMatchObject({ status: 'done', errorCode: null });
      expect(started.fake.calls).toHaveLength(3);
    },
    RETRY_TEST_TIMEOUT_MS,
  );

  it(
    'LLM-R9: three unavailable answers end in failed provider_unavailable, a refusal in provider_error at once',
    async () => {
      const unavailable = await start([new ProviderError('unavailable')]);
      const { finished: unavailableRun } = await runFor(
        unavailable,
        EXTRACT_MEETING,
      );
      expect(unavailableRun).toMatchObject({
        status: 'failed',
        errorCode: 'provider_unavailable',
      });
      expect(unavailable.fake.calls).toHaveLength(3);
      expect(await itemRowsOf(unavailable, EXTRACT_MEETING)).toHaveLength(0);
      await stop();

      const refused = await start([new ProviderError('refused')]);
      const { finished: refusedRun } = await runFor(refused, EXTRACT_MEETING);
      expect(refusedRun).toMatchObject({
        status: 'failed',
        errorCode: 'provider_error',
      });
      expect(refused.fake.calls).toHaveLength(1);
      expect(await itemRowsOf(refused, EXTRACT_MEETING)).toHaveLength(0);
    },
    RETRY_TEST_TIMEOUT_MS,
  );
});
