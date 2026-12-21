import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { runCommand } from './helpers/run-command.js';
import { createTestResources } from './helpers/test-resources.js';

const COMMAND_TEST_TIMEOUT_MS = 90_000;
const MARKED_VALUE = 'MARKED-VALUE-7f3a';
const MARKED_SOURCE_ID = 'meeting-MARKED-SOURCE-7f3a';
const SAMPLE_DIR = fileURLToPath(
  new URL('../../sample-data/', import.meta.url),
);
const LOADED_MEETING = 'meeting-lumiere-lancement';

const sampleMeetingsSchema = z.array(
  z.object({
    id: z.string(),
    started_at: z.string(),
    transcript: z.string(),
  }),
);
const sampleTranscriptSchema = z.object({
  turns: z.array(z.object({ speaker: z.string(), text: z.string() })),
});
const sampleResultSchema = z.object({
  items: z.array(z.object({ type: z.enum(['action', 'decision']) })),
});

async function readSampleJson(relativePath: string): Promise<unknown> {
  return JSON.parse(await readFile(join(SAMPLE_DIR, relativePath), 'utf8'));
}

async function sampleMeeting(sourceId: string) {
  const meetings = sampleMeetingsSchema.parse(
    await readSampleJson('meetings.json'),
  );
  const meeting = meetings.find((candidate) => candidate.id === sourceId);
  if (meeting === undefined) {
    throw new Error(`The sample data has no meeting ${sourceId}.`);
  }
  const transcript = sampleTranscriptSchema.parse(
    await readSampleJson(meeting.transcript),
  );
  return { startedAt: meeting.started_at, turns: transcript.turns };
}

function itemOf(fields: Record<string, unknown>) {
  return {
    type: 'decision',
    text: `Texte ${MARKED_VALUE}`,
    owner: `Owner ${MARKED_VALUE}`,
    sourceTurns: [1],
    ...fields,
  };
}

describe('extraction commands', () => {
  const resources = createTestResources();

  afterEach(async () => {
    await resources.release();
  });

  // A migrated database loaded with the sample data, and what the commands
  // need to run against it.
  async function loadedEnvironment() {
    const database = await resources.migratedDatabase();
    const environment = {
      databaseUrl: database.url,
      dataDir: join(await resources.dataDir(null), 'missing'),
    };
    const seeded = await runCommand('seed', ['sample'], environment);
    expect(seeded.exitCode).toBe(0);
    return environment;
  }

  async function writeResultFile(
    name: string,
    content: unknown,
  ): Promise<string> {
    const path = join(await resources.dataDir(null), name);
    await writeFile(path, JSON.stringify(content));
    return path;
  }

  it(
    'EXT-R20: extraction:prompt prints the prompt of a loaded meeting',
    async () => {
      const environment = await loadedEnvironment();
      const meeting = await sampleMeeting(LOADED_MEETING);

      const result = await runCommand(
        'extraction-prompt',
        [LOADED_MEETING],
        environment,
      );

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe('');
      const lines = result.stdout.trimEnd().split('\n');
      const opening = lines.indexOf('<transcript>');
      const closing = lines.lastIndexOf('</transcript>');
      expect(opening).toBeGreaterThan(-1);
      // One fixed line follows the block: the rule restated (EXT-D13).
      expect(closing).toBe(lines.length - 2);
      expect(lines.at(-1)).toMatch(/transcript is finished/i);
      expect(lines.slice(opening + 1, closing)).toEqual(
        meeting.turns.map(
          (turn, index) => `[${index}] ${turn.speaker}: ${turn.text}`,
        ),
      );
      expect(result.stdout).toContain(meeting.startedAt.slice(0, 10));
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'EXT-R20: extraction:prompt refuses an unknown meeting and a missing argument',
    async () => {
      const environment = await loadedEnvironment();

      const unknown = await runCommand(
        'extraction-prompt',
        [MARKED_SOURCE_ID],
        environment,
      );
      const missing = await runCommand('extraction-prompt', [], environment);

      expect(unknown.timedOut).toBe(false);
      expect(unknown.exitCode).toBe(1);
      expect(unknown.stderr).toContain('No meeting has this source id');
      expect(unknown.stderr).not.toContain(MARKED_SOURCE_ID);
      expect(unknown.stdout).toBe('');
      expect(missing.timedOut).toBe(false);
      expect(missing.exitCode).toBe(1);
      expect(missing.stderr).toContain('Usage: extraction:prompt');
      expect(missing.stdout).toBe('');
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'EXT-R20: extraction:check accepts every recorded result of the sample data',
    async () => {
      const environment = await loadedEnvironment();
      const fileNames = (await readdir(join(SAMPLE_DIR, 'extractions')))
        .filter((name) => name.endsWith('.json'))
        .sort();
      expect(fileNames.length).toBeGreaterThan(0);

      for (const fileName of fileNames) {
        const recorded = sampleResultSchema.parse(
          await readSampleJson(`extractions/${fileName}`),
        );
        const count = (type: 'action' | 'decision') =>
          recorded.items.filter((item) => item.type === type).length;

        const result = await runCommand(
          'extraction-check',
          [join(SAMPLE_DIR, 'extractions', fileName)],
          environment,
        );

        expect(result.timedOut).toBe(false);
        expect(result.exitCode, result.stderr).toBe(0);
        expect(result.stdout).toBe(
          `${fileName} matches the output format and the turns of its meeting: ${count('action')} actions, ${count('decision')} decisions.\n`,
        );
        expect(result.stderr).toBe('');
      }
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'EXT-R20: extraction:check refuses a result that cites a turn missing from the transcript',
    async () => {
      const environment = await loadedEnvironment();
      const fileName = `${LOADED_MEETING}.json`;
      const path = await writeResultFile(fileName, {
        formatVersion: 1,
        items: [
          itemOf({ sourceTurns: [1] }),
          itemOf({ type: 'action', sourceTurns: [] }),
          itemOf({ sourceTurns: [9999] }),
        ],
      });

      const result = await runCommand('extraction-check', [path], environment);

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain(
        `${fileName} does not match the turns of its meeting:`,
      );
      expect(result.stderr).toContain('items[1].sourceTurns');
      expect(result.stderr).toContain('items[2].sourceTurns');
      expect(result.stderr).toContain('9999');
      expect(result.stderr).toContain('An extraction would drop these items.');
      expect(result.stderr).not.toContain('items[0]');
      expect(result.stderr).not.toContain(MARKED_VALUE);
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'EXT-R20: extraction:check refuses a file that does not match the output format, naming the field and no value',
    async () => {
      const environment = await loadedEnvironment();
      const fileName = `${LOADED_MEETING}.json`;
      const path = await writeResultFile(fileName, {
        formatVersion: 1,
        items: [itemOf({ type: 'task' })],
      });

      const result = await runCommand('extraction-check', [path], environment);

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain(fileName);
      expect(result.stderr).toContain('items[0]');
      expect(result.stderr).not.toContain(MARKED_VALUE);
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'EXT-R20: extraction:check says that a bare list of items must be an object, and that a text is too long',
    async () => {
      const environment = await loadedEnvironment();
      const fileName = `${LOADED_MEETING}.json`;
      const bareListPath = await writeResultFile(fileName, [itemOf({})]);

      const bareList = await runCommand(
        'extraction-check',
        [bareListPath],
        environment,
      );

      const tooLongPath = await writeResultFile(fileName, {
        formatVersion: 1,
        items: [itemOf({ text: MARKED_VALUE.repeat(200) })],
      });
      const tooLong = await runCommand(
        'extraction-check',
        [tooLongPath],
        environment,
      );

      expect(bareList.exitCode).toBe(1);
      expect(bareList.stderr).toContain(
        `${fileName}: must be an object with formatVersion and items`,
      );
      expect(bareList.stderr).not.toContain('must be a list');
      expect(tooLong.exitCode).toBe(1);
      expect(tooLong.stderr).toContain(
        `${fileName}: items[0].text: is too long`,
      );
      expect(tooLong.stderr).not.toContain(MARKED_VALUE);
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'EXT-R20: extraction:check refuses a file named after no loaded meeting, or not named .json',
    async () => {
      const environment = await loadedEnvironment();
      const emptyResult = { formatVersion: 1, items: [] };
      const unknownPath = await writeResultFile(
        'meeting-test-unknown.json',
        emptyResult,
      );
      const notJsonPath = await writeResultFile('notes.txt', emptyResult);

      const unknown = await runCommand(
        'extraction-check',
        [unknownPath],
        environment,
      );
      const notJson = await runCommand(
        'extraction-check',
        [notJsonPath],
        environment,
      );

      expect(unknown.timedOut).toBe(false);
      expect(unknown.exitCode).toBe(1);
      expect(unknown.stdout).toBe('');
      expect(unknown.stderr).toContain('No meeting has this source id');
      expect(notJson.timedOut).toBe(false);
      expect(notJson.exitCode).toBe(1);
      expect(notJson.stdout).toBe('');
      expect(notJson.stderr).toContain('notes.txt');
      expect(notJson.stderr).toContain(
        'must be named <meeting source id>.json',
      );
    },
    COMMAND_TEST_TIMEOUT_MS,
  );
});
