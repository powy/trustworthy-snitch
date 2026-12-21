import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../src/core/database/database.js';
import {
  meetings,
  organizations,
  recordedExtractions,
} from '../src/db/schema.js';
import {
  resetDatabase,
  seedDatabase,
} from '../src/platform/data-loading/load-data.js';
import {
  EMPTY_MEETING,
  EXTRACT_MEETING,
  EXTRACT_RECORDED_RESULT,
  FLAKY_MEETING,
  extractionMeetingsContents,
  extractionRecordedResults,
} from './helpers/extraction-data.js';
import { meetingDataFiles, writeMeetingFiles } from './helpers/meeting-data.js';
import { writeRecordedResults } from './helpers/opened-meetings-app.js';
import { runCommand } from './helpers/run-command.js';
import { createTestResources } from './helpers/test-resources.js';

const COMMAND_TEST_TIMEOUT_MS = 90_000;

const payloadSchema = z.object({
  formatVersion: z.literal(1),
  items: z.array(z.unknown()),
});

// What the database holds, by the source id of the meeting.
async function recordedResultsOf(db: Database) {
  const rows = await db
    .select({
      sourceId: meetings.sourceId,
      payload: recordedExtractions.payload,
      failFirstAttempt: recordedExtractions.failFirstAttempt,
    })
    .from(recordedExtractions)
    .innerJoin(meetings, eq(meetings.id, recordedExtractions.meetingId));
  return new Map(rows.map((row) => [row.sourceId, row]));
}

describe('loading the recorded results', () => {
  const resources = createTestResources();

  afterEach(async () => {
    await resources.release();
  });

  async function dataFolderWith(
    recordedResults: Readonly<Record<string, unknown>>,
  ): Promise<string> {
    const directory = await resources.dataDir(meetingDataFiles);
    await writeMeetingFiles(directory, extractionMeetingsContents);
    await writeRecordedResults(directory, recordedResults);
    return directory;
  }

  it('EXT-R19: seed loads the recorded results found beside the data, and so does reset', async () => {
    const database = await resources.migratedDatabase();
    const directory = await dataFolderWith({
      ...extractionRecordedResults,
      'notes.txt': 'not a recorded result',
    });

    await seedDatabase(database.db, 'data', directory);

    const seeded = await recordedResultsOf(database.db);
    expect([...seeded.keys()].sort()).toEqual([
      EMPTY_MEETING,
      EXTRACT_MEETING,
      FLAKY_MEETING,
    ]);
    expect(seeded.get(FLAKY_MEETING)?.failFirstAttempt).toBe(true);
    expect(seeded.get(EXTRACT_MEETING)?.failFirstAttempt).toBe(false);
    expect(seeded.get(EMPTY_MEETING)?.failFirstAttempt).toBe(false);
    const extractPayload = payloadSchema.parse(
      seeded.get(EXTRACT_MEETING)?.payload,
    );
    expect(extractPayload.items).toHaveLength(
      EXTRACT_RECORDED_RESULT.items.length,
    );
    expect(
      payloadSchema.parse(seeded.get(EMPTY_MEETING)?.payload).items,
    ).toEqual([]);
    expect(Object.keys(seeded.get(FLAKY_MEETING)?.payload ?? {})).not.toContain(
      'simulate',
    );

    await database.db.delete(recordedExtractions);
    await resetDatabase(database.db, 'data', directory);

    expect([...(await recordedResultsOf(database.db)).keys()].sort()).toEqual([
      EMPTY_MEETING,
      EXTRACT_MEETING,
      FLAKY_MEETING,
    ]);
  });

  it(
    'EXT-R19: seed fails before writing anything when a recorded result does not match the format',
    async () => {
      const database = await resources.migratedDatabase();
      const directory = await dataFolderWith({
        ...extractionRecordedResults,
        [`${EXTRACT_MEETING}.json`]: {
          formatVersion: 1,
          items: [{ type: 'action', text: '', owner: null, sourceTurns: [1] }],
        },
      });

      await expect(
        seedDatabase(database.db, 'data', directory),
      ).rejects.toMatchObject({
        name: 'DataFileError',
        fileName: `extractions/${EXTRACT_MEETING}.json`,
      });
      expect(await database.db.select().from(organizations)).toEqual([]);
      const result = await runCommand('seed', ['data'], {
        databaseUrl: database.url,
        dataDir: directory,
      });

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr).toContain(`extractions/${EXTRACT_MEETING}.json`);
      expect(await database.db.select().from(organizations)).toEqual([]);
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it('EXT-R19: seed fails before writing anything when a recorded result names no meeting', async () => {
    const database = await resources.migratedDatabase();
    const directory = await dataFolderWith({
      ...extractionRecordedResults,
      'meeting-test-unknown.json': { formatVersion: 1, items: [] },
    });

    await expect(
      seedDatabase(database.db, 'data', directory),
    ).rejects.toMatchObject({
      name: 'DataFileError',
      fileName: 'extractions/meeting-test-unknown.json',
    });

    expect(await database.db.select().from(organizations)).toEqual([]);
    expect(await recordedResultsOf(database.db)).toEqual(new Map());
  });

  it('EXT-R19: the recorded results of the sample data are loaded', async () => {
    const database = await resources.migratedDatabase();
    const missingDirectory = join(await resources.dataDir(null), 'missing');

    await seedDatabase(database.db, 'sample', missingDirectory);

    const seeded = await recordedResultsOf(database.db);
    expect([...seeded.keys()].sort()).toEqual([
      'meeting-lumiere-lancement',
      'meeting-moulin-point-rapide',
      'meeting-moulin-qualite',
    ]);
    expect(seeded.get('meeting-moulin-qualite')?.failFirstAttempt).toBe(true);
  });
});
