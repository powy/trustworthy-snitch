import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Database } from '../src/core/database/database.js';
import { buildExtractionPrompt } from '../src/features/extraction/extraction-prompt.js';
import {
  findMeetingBySourceId,
  listMeetingTurns,
} from '../src/features/extraction/extraction.repository.js';
import { createLlmExtractor } from '../src/features/extraction/llm/llm-extractor.js';
import { ProviderError } from '../src/features/extraction/llm/llm-provider.js';
import { readRecordedResultFile } from '../src/platform/data-loading/load-data.js';
import {
  ExtractionRecordFailedError,
  InvalidModelOutputError,
  MeetingNotFoundError,
  RecordedResultExistsError,
  UnusableSourceIdError,
} from '../src/cli/extraction-command-errors.js';
import { recordExtraction } from '../src/cli/record-extraction.js';
import { createFakeLlmProvider } from './helpers/fake-llm-provider.js';
import {
  LLM_TEST_MAX_OUTPUT_TOKENS,
  LLM_TEST_MODEL,
  MODEL_TOKENS,
  completionOf,
} from './helpers/llm-data.js';
import { runCommand } from './helpers/run-command.js';
import { createTestResources } from './helpers/test-resources.js';

const RECORD_TEST_TIMEOUT_MS = 90_000;
const LOADED_MEETING = 'meeting-lumiere-lancement';
const LOADED_FILE_NAME = `${LOADED_MEETING}.json`;
const UNKNOWN_MEETING = 'meeting-test-unknown-record';
const TEST_API_KEY = 'test-key-not-a-real-key';

const VALID_ANSWER = {
  formatVersion: 1,
  items: [
    {
      type: 'action',
      text: 'Relever les hauteurs sous poutre de la halle',
      owner: 'Salomé Testeur',
      dueText: 'vendredi',
      dueDate: '2026-03-06',
      sourceTurns: [4],
    },
    {
      type: 'decision',
      text: 'Choisir un catalogue standard pour la nef',
      owner: null,
      sourceTurns: [2, 3],
    },
  ],
};

function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(keysOf);
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, inner]) => [
      key,
      ...keysOf(inner),
    ]);
  }
  return [];
}

function failureCodeOf(error: unknown): string | null {
  return error instanceof ExtractionRecordFailedError ? error.code : null;
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

describe('extraction:record', () => {
  const resources = createTestResources();

  afterEach(async () => {
    await resources.release();
  });

  // A migrated database loaded with the sample data, and a fresh folder that
  // does not exist yet for the recorded results.
  async function loadedEnvironment() {
    const database = await resources.migratedDatabase();
    const environment = {
      databaseUrl: database.url,
      dataDir: join(await resources.dataDir(null), 'missing'),
    };
    const seeded = await runCommand('seed', ['sample'], environment);
    expect(seeded.exitCode).toBe(0);
    const extractionsDirectory = join(
      await resources.dataDir(null),
      'extractions',
    );
    return { database, environment, extractionsDirectory };
  }

  function fakeExtractor(answers: Parameters<typeof createFakeLlmProvider>[0]) {
    const fake = createFakeLlmProvider(answers);
    const logLines: string[] = [];
    const extractor = createLlmExtractor(fake.provider, {
      model: LLM_TEST_MODEL,
      maxOutputTokens: LLM_TEST_MAX_OUTPUT_TOKENS,
      logger: {
        log: (message) => logLines.push(message),
        error: (message) => logLines.push(message),
      },
      wait: async () => {},
    });
    return { extractor, fake };
  }

  async function record(
    db: Database,
    extractionsDirectory: string,
    answers: Parameters<typeof createFakeLlmProvider>[0],
    meetingSourceId = LOADED_MEETING,
  ) {
    const { extractor, fake } = fakeExtractor(answers);
    const attempt = recordExtraction({
      db,
      extractor,
      meetingSourceId,
      extractionsDirectory,
    });
    return { attempt, fake };
  }

  async function filesIn(directory: string): Promise<string[]> {
    return (await exists(directory)) ? readdir(directory) : [];
  }

  it(
    'LLM-R11: records the model answer as a recorded result file of the meeting',
    async () => {
      const { database, extractionsDirectory } = await loadedEnvironment();

      const { attempt, fake } = await record(
        database.db,
        extractionsDirectory,
        [completionOf(VALID_ANSWER)],
      );
      const recorded = await attempt;

      expect(recorded).toEqual({
        fileName: LOADED_FILE_NAME,
        actionCount: 1,
        decisionCount: 1,
        usage: MODEL_TOKENS,
        turnProblems: [],
      });
      const path = join(extractionsDirectory, LOADED_FILE_NAME);
      const read = await readRecordedResultFile(path);
      expect(read.meetingSourceId).toBe(LOADED_MEETING);
      expect(read.result.output).toEqual(VALID_ANSWER);
      const meeting = await findMeetingBySourceId(database.db, LOADED_MEETING);
      if (meeting === null) {
        throw new Error('the sample meeting is not loaded');
      }
      expect(fake.calls).toHaveLength(1);
      expect(fake.calls[0]?.prompt).toBe(
        buildExtractionPrompt({
          meetingStartedAt: meeting.startedAt,
          organizationLanguage: meeting.organizationLanguage,
          turns: await listMeetingTurns(database.db, meeting.id),
        }),
      );
    },
    RECORD_TEST_TIMEOUT_MS,
  );

  it(
    'LLM-R11: the written file passes extraction:check',
    async () => {
      const { database, environment, extractionsDirectory } =
        await loadedEnvironment();
      const { attempt } = await record(database.db, extractionsDirectory, [
        completionOf(VALID_ANSWER),
      ]);
      await attempt;

      const checked = await runCommand(
        'extraction-check',
        [join(extractionsDirectory, LOADED_FILE_NAME)],
        environment,
      );

      expect(checked.timedOut).toBe(false);
      expect(checked.exitCode, checked.stderr).toBe(0);
    },
    RECORD_TEST_TIMEOUT_MS,
  );

  it(
    'LLM-R11, LLM-R5: a status or review state in the answer is not written',
    async () => {
      const { database, extractionsDirectory } = await loadedEnvironment();
      const answer = {
        formatVersion: 1,
        items: VALID_ANSWER.items.map((item) => ({
          ...item,
          status: 'done',
          reviewState: 'validated',
          origin: 'human',
        })),
      };
      const { attempt } = await record(database.db, extractionsDirectory, [
        completionOf(answer),
      ]);
      await attempt;

      const written: unknown = JSON.parse(
        await readFile(join(extractionsDirectory, LOADED_FILE_NAME), 'utf8'),
      );

      const keys = keysOf(written);
      expect(keys).toContain('items');
      expect(keys).not.toContain('status');
      expect(keys).not.toContain('reviewState');
      expect(keys).not.toContain('origin');
    },
    RECORD_TEST_TIMEOUT_MS,
  );

  it(
    'LLM-R11: an answer that is not JSON, or not the format, writes nothing',
    async () => {
      const { database, extractionsDirectory } = await loadedEnvironment();

      for (const answer of ['not json', { formatVersion: 2, items: [] }]) {
        const { attempt } = await record(database.db, extractionsDirectory, [
          completionOf(answer),
        ]);
        await expect(attempt).rejects.toBeInstanceOf(InvalidModelOutputError);
        expect(await filesIn(extractionsDirectory)).toEqual([]);
      }
    },
    RECORD_TEST_TIMEOUT_MS,
  );

  it(
    'LLM-R11: an answer citing a turn the meeting does not have is written and reported',
    async () => {
      const { database, extractionsDirectory } = await loadedEnvironment();
      const answer = {
        formatVersion: 1,
        items: [{ ...VALID_ANSWER.items[1], sourceTurns: [9999] }],
      };
      const { attempt } = await record(database.db, extractionsDirectory, [
        completionOf(answer),
      ]);

      const recorded = await attempt;

      expect(recorded.turnProblems).toEqual([
        { itemPosition: 0, reason: 'unknown_turn', turnIndex: 9999 },
      ]);
      const read = await readRecordedResultFile(
        join(extractionsDirectory, LOADED_FILE_NAME),
      );
      expect(read.result.output.items).toHaveLength(1);
    },
    RECORD_TEST_TIMEOUT_MS,
  );

  it(
    'LLM-R11: an existing file is never overwritten and the provider is not called',
    async () => {
      const { database, extractionsDirectory } = await loadedEnvironment();
      const path = join(extractionsDirectory, LOADED_FILE_NAME);
      const knownContent = '{"formatVersion":1,"items":[]}\n';
      await mkdir(extractionsDirectory, { recursive: true });
      await writeFile(path, knownContent);
      const { attempt, fake } = await record(
        database.db,
        extractionsDirectory,
        [completionOf(VALID_ANSWER)],
      );

      await expect(attempt).rejects.toBeInstanceOf(RecordedResultExistsError);

      expect(fake.calls).toHaveLength(0);
      expect(await readFile(path, 'utf8')).toBe(knownContent);
    },
    RECORD_TEST_TIMEOUT_MS,
  );

  it(
    'LLM-R11: a file that appears while the model answers is not overwritten',
    async () => {
      const { database, extractionsDirectory } = await loadedEnvironment();
      const path = join(extractionsDirectory, LOADED_FILE_NAME);
      const knownContent = '{"formatVersion":1,"items":[]}\n';

      const attempt = recordExtraction({
        db: database.db,
        extractor: {
          name: 'llm',
          model: LLM_TEST_MODEL,
          extract: async () => {
            await writeFile(path, knownContent);
            return { output: VALID_ANSWER, usage: MODEL_TOKENS };
          },
        },
        meetingSourceId: LOADED_MEETING,
        extractionsDirectory,
      });

      await expect(attempt).rejects.toBeInstanceOf(RecordedResultExistsError);
      expect(await readFile(path, 'utf8')).toBe(knownContent);
    },
    RECORD_TEST_TIMEOUT_MS,
  );

  it(
    'LLM-R11: a target folder that cannot be used is refused before any call',
    async () => {
      const { database, extractionsDirectory } = await loadedEnvironment();
      const knownContent = 'not a folder\n';
      await mkdir(dirname(extractionsDirectory), { recursive: true });
      await writeFile(extractionsDirectory, knownContent);
      const { attempt, fake } = await record(
        database.db,
        extractionsDirectory,
        [completionOf(VALID_ANSWER)],
      );

      await expect(attempt).rejects.toThrow();

      expect(fake.calls).toHaveLength(0);
      expect(await readFile(extractionsDirectory, 'utf8')).toBe(knownContent);
    },
    RECORD_TEST_TIMEOUT_MS,
  );

  it(
    'LLM-R11: an unknown meeting is refused before any call',
    async () => {
      const { database, extractionsDirectory } = await loadedEnvironment();
      const { attempt, fake } = await record(
        database.db,
        extractionsDirectory,
        [completionOf(VALID_ANSWER)],
        UNKNOWN_MEETING,
      );

      await expect(attempt).rejects.toBeInstanceOf(MeetingNotFoundError);

      expect(fake.calls).toHaveLength(0);
      expect(await filesIn(extractionsDirectory)).toEqual([]);
    },
    RECORD_TEST_TIMEOUT_MS,
  );

  it(
    'LLM-R11: a source id that cannot be a file name is refused before any call',
    async () => {
      const { database, extractionsDirectory } = await loadedEnvironment();
      const { attempt, fake } = await record(
        database.db,
        extractionsDirectory,
        [completionOf(VALID_ANSWER)],
        '../escape',
      );

      await expect(attempt).rejects.toBeInstanceOf(UnusableSourceIdError);

      expect(fake.calls).toHaveLength(0);
      expect(await filesIn(extractionsDirectory)).toEqual([]);
    },
    RECORD_TEST_TIMEOUT_MS,
  );

  it(
    'LLM-R11, LLM-R9: a provider that stays unavailable, or refuses, writes nothing',
    async () => {
      const { database, extractionsDirectory } = await loadedEnvironment();

      const unavailable = await record(database.db, extractionsDirectory, [
        new ProviderError('unavailable'),
      ]);
      const unavailableFailure: unknown = await unavailable.attempt.then(
        () => null,
        (error: unknown) => error,
      );
      const refused = await record(database.db, extractionsDirectory, [
        new ProviderError('refused'),
      ]);
      const refusedFailure: unknown = await refused.attempt.then(
        () => null,
        (error: unknown) => error,
      );

      expect(unavailableFailure).toBeInstanceOf(ExtractionRecordFailedError);
      expect(failureCodeOf(unavailableFailure)).toBe('provider_unavailable');
      expect(unavailable.fake.calls).toHaveLength(3);
      expect(refusedFailure).toBeInstanceOf(ExtractionRecordFailedError);
      expect(failureCodeOf(refusedFailure)).toBe('provider_error');
      expect(refused.fake.calls).toHaveLength(1);
      expect(await filesIn(extractionsDirectory)).toEqual([]);
    },
    RECORD_TEST_TIMEOUT_MS,
  );

  it(
    'LLM-R11: the command refuses to run without the model configuration',
    async () => {
      const { environment } = await loadedEnvironment();

      const result = await runCommand(
        'extraction-record',
        [LOADED_MEETING],
        environment,
      );

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain('EXTRACTOR=llm');
      expect(await exists(join(environment.dataDir, 'extractions'))).toBe(
        false,
      );
    },
    RECORD_TEST_TIMEOUT_MS,
  );

  it(
    'LLM-R11: the command refuses a missing argument and an unknown meeting',
    async () => {
      const { environment } = await loadedEnvironment();
      const modelEnv = {
        EXTRACTOR: 'llm',
        LLM_PROVIDER: 'anthropic',
        LLM_MODEL: 'test-model',
        LLM_API_KEY: TEST_API_KEY,
      };

      const missing = await runCommand('extraction-record', [], environment, {
        env: modelEnv,
      });
      const unknown = await runCommand(
        'extraction-record',
        [UNKNOWN_MEETING],
        environment,
        { env: modelEnv },
      );

      expect(missing.timedOut).toBe(false);
      expect(missing.exitCode).toBe(1);
      expect(missing.stderr).toContain(
        'Usage: extraction:record <meeting source id>',
      );
      expect(unknown.timedOut).toBe(false);
      expect(unknown.exitCode).toBe(1);
      expect(unknown.stderr).toContain('No meeting has this source id');
      expect(unknown.stderr).not.toContain(TEST_API_KEY);
    },
    RECORD_TEST_TIMEOUT_MS,
  );
});
