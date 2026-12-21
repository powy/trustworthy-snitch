import { inspect } from 'node:util';
import { eq } from 'drizzle-orm';
import { extractionRuns, meetings } from '../src/db/schema.js';
import { seedDatabase } from '../src/platform/data-loading/load-data.js';
import { createAnthropicProvider } from '../src/features/extraction/llm/anthropic-provider.js';
import { createLlmExtractor } from '../src/features/extraction/llm/llm-extractor.js';
import { PROMPT_VERSION } from '../src/features/extraction/extractor.js';
import { insertPendingRun } from '../src/features/extraction/extraction.repository.js';
import { runExtraction } from '../src/features/extraction/run-extraction.js';
import {
  EXTRACT_ITEM_TEXTS,
  EXTRACT_MEETING,
  EXTRACT_TURNS,
  extractionMeetingsContents,
  extractionRecordedResults,
} from './helpers/extraction-data.js';
import {
  errorAnswer,
  messageAnswer,
  startFakeAnthropicApi,
  type FakeAnthropicApi,
} from './helpers/fake-anthropic-api.js';
import { EXTRACT_MODEL_ANSWER, MODEL_TOKENS } from './helpers/llm-data.js';
import { meetingDataFiles, writeMeetingFiles } from './helpers/meeting-data.js';
import { writeRecordedResults } from './helpers/opened-meetings-app.js';
import { userIdOfSourceId } from './helpers/session-fixtures.js';
import { createTestResources } from './helpers/test-resources.js';

const API_KEY = 'test-key-not-a-real-key-for-the-logs';
const MODEL = 'test-model';
// Nothing truncated: a printed object is searched as a whole.
const INSPECT_ALL = {
  depth: Infinity,
  maxArrayLength: Infinity,
  maxStringLength: Infinity,
  breakLength: Infinity,
};

describe('the logs of a run with the real model path', () => {
  const resources = createTestResources();
  let api: FakeAnthropicApi | undefined;

  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await api?.close();
    api = undefined;
    await resources.release();
  });

  it('LLM-R10: no log line holds a transcript text, the prompt, the answer or the key, and the lines carry ids and token counts', async () => {
    const database = await resources.migratedDatabase();
    const directory = await resources.dataDir(meetingDataFiles);
    await writeMeetingFiles(directory, extractionMeetingsContents);
    await writeRecordedResults(directory, extractionRecordedResults);
    await seedDatabase(database.db, 'data', directory);
    const [meeting] = await database.db
      .select({ id: meetings.id, organizationId: meetings.organizationId })
      .from(meetings)
      .where(eq(meetings.sourceId, EXTRACT_MEETING));
    if (meeting === undefined) {
      throw new Error('the extract meeting was not loaded');
    }
    const run = await insertPendingRun(database.db, {
      organizationId: meeting.organizationId,
      meetingId: meeting.id,
      attempt: 1,
      extractor: 'llm',
      model: MODEL,
      promptVersion: PROMPT_VERSION,
      inputFingerprint: 'fingerprint-for-the-log-test',
      requestedBy: await userIdOfSourceId(database.db, 'user-test-g3'),
    });
    api = await startFakeAnthropicApi([
      errorAnswer(429, 'rate_limit_error'),
      messageAnswer(JSON.stringify(EXTRACT_MODEL_ANSWER), MODEL_TOKENS),
    ]);
    const lines: string[] = [];
    const capture = {
      log: (message: string) => lines.push(message),
      error: (message: string) => lines.push(message),
    };
    // What the SDK would print on its own, at its most verbose setting: it
    // must stay silent, whatever the shell asks for.
    vi.stubEnv('ANTHROPIC_LOG', 'debug');
    const processOutput: unknown[] = [];
    const record = (...written: unknown[]) => {
      processOutput.push(...written);
    };
    for (const method of ['debug', 'info', 'log', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation(record);
    }
    for (const stream of [process.stdout, process.stderr]) {
      vi.spyOn(stream, 'write').mockImplementation((chunk) => {
        record(chunk);
        return true;
      });
    }
    const extractor = createLlmExtractor(
      createAnthropicProvider(
        { model: MODEL, apiKey: API_KEY },
        { baseUrl: api.baseUrl },
      ),
      {
        model: MODEL,
        maxOutputTokens: 1500,
        logger: capture,
        retryDelaysMs: [10],
      },
    );

    await runExtraction(database.db, extractor, run.id, capture);
    vi.restoreAllMocks();

    const [finished] = await database.db
      .select()
      .from(extractionRuns)
      .where(eq(extractionRuns.id, run.id));
    expect(finished).toMatchObject({ status: 'done' });
    expect(api.requests).toHaveLength(2);
    const prompt = JSON.stringify(api.requests[1]?.body);
    expect(prompt).toContain(EXTRACT_TURNS[1]?.text);
    const forbiddenTexts = [
      ...EXTRACT_TURNS.map((turn) => turn.text),
      ...EXTRACT_TURNS.map((turn) => turn.speaker),
      EXTRACT_ITEM_TEXTS.supplierSheet,
      EXTRACT_ITEM_TEXTS.seasonalBrew,
      'ISMAEL testeur',
      API_KEY,
      'Extract the actions and the decisions',
    ];
    expect(lines.length).toBeGreaterThan(0);
    const printed = processOutput.map((written) =>
      inspect(written, INSPECT_ALL),
    );
    for (const line of [...lines, ...printed]) {
      for (const forbiddenText of forbiddenTexts) {
        expect(line, forbiddenText).not.toContain(forbiddenText);
      }
    }
    expect(lines.some((line) => line.includes(run.id))).toBe(true);
    expect(
      lines.some(
        (line) =>
          line.includes(String(MODEL_TOKENS.inputTokens)) &&
          line.includes(String(MODEL_TOKENS.outputTokens)),
      ),
    ).toBe(true);
  });
});
