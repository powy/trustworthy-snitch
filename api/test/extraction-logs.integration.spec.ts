import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { meetings, recordedExtractions } from '../src/db/schema.js';
import { seedDatabase } from '../src/platform/data-loading/load-data.js';
import {
  EMPTY_MEETING,
  EXTRACT_ITEM_TEXTS,
  EXTRACT_MEETING,
  EXTRACT_TURNS,
  OPEN_MEETING,
  extractionMeetingsContents,
  extractionRecordedResults,
  runSchema,
  type RunBody,
} from './helpers/extraction-data.js';
import { meetingDataFiles, writeMeetingFiles } from './helpers/meeting-data.js';
import { writeRecordedResults } from './helpers/opened-meetings-app.js';
import { DEMO_PASSWORD, emailOfSourceId } from './helpers/session-fixtures.js';
import { createTestResources } from './helpers/test-resources.js';

const apiRoot = fileURLToPath(new URL('../', import.meta.url));
const START_TIMEOUT_MS = 20_000;
const RUN_TIMEOUT_MS = 15_000;
const LOGS_TEST_TIMEOUT_MS = 90_000;

// Texts that must never reach a log: the turns of the transcripts and the
// items and owner names of the recorded results.
const FORBIDDEN_TEXTS = [
  ...EXTRACT_TURNS.map((turn) => turn.text),
  ...Object.values(EXTRACT_ITEM_TEXTS),
  'ismael  TESTEUR',
  'Zoé Externe',
  'Jeanne',
  'Rien à signaler.',
  'Merci de nous recevoir.',
];

const runBodySchema = z.object({ run: runSchema.nullable() });

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port =
        typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function hasExited(child: ChildProcess): boolean {
  return child.exitCode !== null || child.signalCode !== null;
}

async function waitUntilHealthy(baseUrl: string, child: ChildProcess) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline && !hasExited(child)) {
    try {
      const response = await fetch(`${baseUrl}/api/healthz`);
      if (response.status === 200) {
        return;
      }
    } catch {
      // The server is not listening yet.
    }
    await delay(100);
  }
  throw new Error('the API process did not become healthy');
}

describe('the logs of an extraction', () => {
  const resources = createTestResources();
  let child: ChildProcess | undefined;

  afterEach(async () => {
    child?.kill('SIGKILL');
    child = undefined;
    await resources.release();
  });

  it(
    'EXT-R21: no log line contains a transcript text, a prompt or an item text',
    async () => {
      const database = await resources.migratedDatabase();
      const directory = await resources.dataDir(meetingDataFiles);
      await writeMeetingFiles(directory, extractionMeetingsContents);
      await writeRecordedResults(directory, extractionRecordedResults);
      await seedDatabase(database.db, 'data', directory);
      const [emptyMeeting] = await database.db
        .select({ id: meetings.id })
        .from(meetings)
        .where(eq(meetings.sourceId, EMPTY_MEETING));
      await database.db
        .update(recordedExtractions)
        .set({ payload: { formatVersion: 1, items: [{ type: 'task' }] } })
        .where(eq(recordedExtractions.meetingId, emptyMeeting?.id ?? ''));
      const meetingIdOf = async (sourceId: string) => {
        const [row] = await database.db
          .select({ id: meetings.id })
          .from(meetings)
          .where(eq(meetings.sourceId, sourceId));
        if (row === undefined) {
          throw new Error(`no meeting under ${sourceId}`);
        }
        return row.id;
      };
      const port = await freePort();
      const baseUrl = `http://127.0.0.1:${port}`;
      const spawned = spawn(process.execPath, ['dist/main.js'], {
        cwd: apiRoot,
        env: {
          ...process.env,
          // No test calls a model, whatever the shell exports.
          EXTRACTOR: 'replay',
          DATABASE_URL: database.url,
          API_PORT: String(port),
          LOG_LEVEL: 'trace',
          REPLAY_DELAY_MS: '50',
          DATA_DIR: directory,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      child = spawned;
      let output = '';
      spawned.stdout.on('data', (chunk: Buffer) => {
        output += chunk.toString();
      });
      spawned.stderr.on('data', (chunk: Buffer) => {
        output += chunk.toString();
      });
      await waitUntilHealthy(baseUrl, spawned);
      const session = await fetch(`${baseUrl}/api/auth/sign-in`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: await emailOfSourceId(database.db, 'user-test-g3'),
          password: DEMO_PASSWORD,
        }),
      });
      expect(session.status).toBe(204);
      const cookie =
        (session.headers.getSetCookie()[0] ?? '').split(';')[0] ?? '';
      const headers = { cookie };

      async function runToTheEnd(meetingSourceId: string): Promise<RunBody> {
        const meetingId = await meetingIdOf(meetingSourceId);
        const started = await fetch(
          `${baseUrl}/api/meetings/${meetingId}/extractions`,
          { method: 'POST', headers },
        );
        expect(started.status, meetingSourceId).toBe(202);
        const deadline = Date.now() + RUN_TIMEOUT_MS;
        while (Date.now() < deadline) {
          const latest = await fetch(
            `${baseUrl}/api/meetings/${meetingId}/extractions/latest`,
            { headers },
          );
          const { run } = runBodySchema.parse(await latest.json());
          if (
            run !== null &&
            (run.status === 'done' || run.status === 'failed')
          ) {
            return run;
          }
          await delay(50);
        }
        throw new Error(`the run of ${meetingSourceId} did not finish`);
      }

      const done = await runToTheEnd(EXTRACT_MEETING);
      const noResult = await runToTheEnd(OPEN_MEETING);
      const invalidOutput = await runToTheEnd(EMPTY_MEETING);

      expect(done.status).toBe('done');
      expect(noResult).toMatchObject({
        status: 'failed',
        errorCode: 'no_recorded_result',
      });
      expect(invalidOutput).toMatchObject({
        status: 'failed',
        errorCode: 'invalid_output',
      });
      spawned.kill('SIGTERM');
      await new Promise((resolve) => spawned.once('close', resolve));
      // The logs are not empty: the runs are logged, by their identifiers.
      expect(output).toContain(done.id);
      expect(output).toContain(noResult.id);
      expect(output).toContain(invalidOutput.id);
      for (const forbiddenText of FORBIDDEN_TEXTS) {
        expect(output, forbiddenText).not.toContain(forbiddenText);
      }
    },
    LOGS_TEST_TIMEOUT_MS,
  );
});
