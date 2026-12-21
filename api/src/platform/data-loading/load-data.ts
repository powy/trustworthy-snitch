import { access, readdir, readFile, stat } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hash } from '@node-rs/argon2';
import { getTableName, is, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { DEFAULT_SEED_DEMO_PASSWORD } from '../../core/config/config.js';
import type { Database } from '../../core/database/database.js';
import * as schema from '../../db/schema.js';
import { recordedResultFileSchema } from '../extraction-output/extractor-output.js';
import {
  DataFileError,
  parseDataFiles,
  parseFile,
  type DataSet,
  type DataSourceKind,
  type TranscriptTurnRecord,
} from './data-files.js';
import { parseTranscriptFile, resolveTranscriptPath } from './meeting-files.js';
import {
  chooseDemoLoadStep,
  DemoLoadRefusedError,
  type DemoLoadStep,
} from './data-source.js';

// api/src/platform/data-loading and api/dist/platform/data-loading are at the
// same depth: four levels up is the repository root.
export const SAMPLE_DATA_DIR: string = fileURLToPath(
  new URL('../../../../sample-data/', import.meta.url),
);

export const MAX_DATA_FILE_BYTES = 10 * 1024 * 1024;

const ORGANIZATIONS_FILE = 'organizations.json';
const USERS_FILE = 'users.json';
const MEETINGS_FILE = 'meetings.json';
export const RECORDED_RESULTS_FOLDER = 'extractions';
// A statement takes at most 65535 parameters; the widest row, a transcript
// turn, has 7 columns to write.
const INSERT_BATCH_SIZE = 1000;

export class DatabaseAlreadyLoadedError extends Error {
  constructor() {
    super('The database already holds data: use reset to replace it.');
    this.name = 'DatabaseAlreadyLoadedError';
  }
}

export type LoadSummary = Readonly<{
  source: DataSourceKind;
  organizationCount: number;
  userCount: number;
}>;

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export function isMissingFileError(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    (error.code === 'ENOENT' || error.code === 'ENOTDIR')
  );
}

// For a file that may be absent. Only a missing file or folder means "not
// there": any other error is reported.
async function fileExists(path: string, fileName: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (isMissingFileError(error)) {
      return false;
    }
    throw new DataFileError(fileName, null, 'cannot be read');
  }
}

// BASE-R3, BASE-D8: each source has its own folder, and DATA_DIR is never
// looked at for the sample.
function directoryOfSource(
  sourceKind: DataSourceKind,
  dataDir: string,
): string {
  return sourceKind === 'data' ? resolve(dataDir) : SAMPLE_DATA_DIR;
}

// The error names the file and field the caller chose, never the path: a
// transcript path may carry a meeting title.
async function readBoundedTextFile(
  path: string,
  refuse: (reason: string) => DataFileError,
): Promise<string> {
  try {
    const { size } = await stat(path);
    if (size > MAX_DATA_FILE_BYTES) {
      throw refuse(`is larger than ${MAX_DATA_FILE_BYTES} bytes`);
    }
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error instanceof DataFileError) {
      throw error;
    }
    if (isMissingFileError(error)) {
      throw refuse('was not found');
    }
    throw refuse('cannot be read');
  }
}

function readDataFile(directory: string, fileName: string): Promise<string> {
  return readBoundedTextFile(
    join(directory, fileName),
    (reason) => new DataFileError(fileName, null, reason),
  );
}

type TranscriptTurnsBySourceId = ReadonlyMap<
  string,
  readonly TranscriptTurnRecord[]
>;

export type RecordedResult = z.output<typeof recordedResultFileSchema>;

type RecordedResultsBySourceId = ReadonlyMap<string, RecordedResult>;

// The data files, read and checked: what the transaction then writes.
export type LoadedData = Readonly<{
  dataSet: DataSet;
  transcriptTurns: TranscriptTurnsBySourceId;
  recordedResults: RecordedResultsBySourceId;
}>;

export const RECORDED_RESULT_SUFFIX = '.json';

// The meeting source id a recorded result file is named after, or null when
// the name is not `<meeting source id>.json`.
function meetingSourceIdOfResultFile(fileName: string): string | null {
  const isNamedAfterMeeting =
    fileName.endsWith(RECORDED_RESULT_SUFFIX) &&
    fileName.length > RECORDED_RESULT_SUFFIX.length;
  return isNamedAfterMeeting
    ? fileName.slice(0, -RECORDED_RESULT_SUFFIX.length)
    : null;
}

async function readRecordedResult(
  path: string,
  reportedFileName: string,
): Promise<RecordedResult> {
  const json = await readBoundedTextFile(
    path,
    (reason) => new DataFileError(reportedFileName, null, reason),
  );
  return parseFile(
    reportedFileName,
    json,
    recordedResultFileSchema,
    'must be an object with formatVersion and items',
  );
}

// The files of `extractions/` named `<meeting source id>.json` (EXT-R19).
// The folder is optional; other file names are ignored.
async function recordedResultFileNames(directory: string): Promise<string[]> {
  try {
    const entries = await readdir(join(directory, RECORDED_RESULTS_FOLDER));
    return entries
      .filter((name) => meetingSourceIdOfResultFile(name) !== null)
      .sort();
  } catch (error) {
    if (isMissingFileError(error)) {
      return [];
    }
    throw new DataFileError(RECORDED_RESULTS_FOLDER, null, 'cannot be read');
  }
}

async function readRecordedResults(
  directory: string,
  meetings: DataSet['meetings'],
): Promise<RecordedResultsBySourceId> {
  const meetingSourceIds = new Set(meetings.map((meeting) => meeting.sourceId));
  const resultsBySourceId = new Map<string, RecordedResult>();
  for (const name of await recordedResultFileNames(directory)) {
    const fileName = `${RECORDED_RESULTS_FOLDER}/${name}`;
    const sourceId = meetingSourceIdOfResultFile(name);
    if (sourceId === null || !meetingSourceIds.has(sourceId)) {
      throw new DataFileError(
        fileName,
        null,
        'names no meeting of meetings.json',
      );
    }
    resultsBySourceId.set(
      sourceId,
      await readRecordedResult(
        join(directory, RECORDED_RESULTS_FOLDER, name),
        fileName,
      ),
    );
  }
  return resultsBySourceId;
}

// EXT-R20: one recorded result file, named `<meeting source id>.json`.
export async function readRecordedResultFile(
  path: string,
): Promise<Readonly<{ meetingSourceId: string; result: RecordedResult }>> {
  const fileName = basename(path);
  const meetingSourceId = meetingSourceIdOfResultFile(fileName);
  if (meetingSourceId === null) {
    throw new DataFileError(
      fileName,
      null,
      'must be named <meeting source id>.json',
    );
  }
  return { meetingSourceId, result: await readRecordedResult(path, fileName) };
}

async function readTranscriptTurns(
  directory: string,
  meetings: DataSet['meetings'],
): Promise<TranscriptTurnsBySourceId> {
  const turnsBySourceId = new Map<string, readonly TranscriptTurnRecord[]>();
  for (const [position, meeting] of meetings.entries()) {
    const path = resolveTranscriptPath(
      directory,
      position,
      meeting.transcriptPath,
    );
    const transcriptJson = await readBoundedTextFile(
      path,
      (reason) =>
        new DataFileError(MEETINGS_FILE, `[${position}].transcript`, reason),
    );
    turnsBySourceId.set(
      meeting.sourceId,
      parseTranscriptFile(position, meeting.sourceId, transcriptJson),
    );
  }
  return turnsBySourceId;
}

// meetings.json is optional: a folder without it has no meetings.
export async function readDataSet(directory: string): Promise<LoadedData> {
  const organizationsJson = await readDataFile(directory, ORGANIZATIONS_FILE);
  const usersJson = await readDataFile(directory, USERS_FILE);
  const hasMeetingsFile = await fileExists(
    join(directory, MEETINGS_FILE),
    MEETINGS_FILE,
  );
  const meetingsJson = hasMeetingsFile
    ? await readDataFile(directory, MEETINGS_FILE)
    : undefined;
  const dataSet = parseDataFiles({
    organizationsJson,
    usersJson,
    meetingsJson,
  });
  return {
    dataSet,
    transcriptTurns: await readTranscriptTurns(directory, dataSet.meetings),
    recordedResults: await readRecordedResults(directory, dataSet.meetings),
  };
}

function inBatches<Item>(items: readonly Item[], batchSize: number): Item[][] {
  const batches: Item[][] = [];
  for (let start = 0; start < items.length; start += batchSize) {
    batches.push(items.slice(start, start + batchSize));
  }
  return batches;
}

type InsertedIds = ReadonlyMap<string, string>;

async function insertOrganizations(
  transaction: Transaction,
  organizations: DataSet['organizations'],
): Promise<InsertedIds> {
  const idBySourceId = new Map<string, string>();
  for (const batch of inBatches(organizations, INSERT_BATCH_SIZE)) {
    const rows = await transaction
      .insert(schema.organizations)
      .values(batch)
      .returning({
        id: schema.organizations.id,
        sourceId: schema.organizations.sourceId,
      });
    for (const row of rows) {
      idBySourceId.set(row.sourceId, row.id);
    }
  }
  return idBySourceId;
}

async function insertUsers(
  transaction: Transaction,
  users: DataSet['users'],
  organizationIds: InsertedIds,
  passwordHash: string,
): Promise<InsertedIds> {
  const idBySourceId = new Map<string, string>();
  for (const batch of inBatches(users, INSERT_BATCH_SIZE)) {
    const rows = await transaction
      .insert(schema.users)
      .values(
        batch.map((user) => ({
          sourceId: user.sourceId,
          organizationId: requireId(organizationIds, user.organizationSourceId),
          name: user.name,
          email: user.email,
          title: user.title,
          role: user.role,
          passwordHash,
        })),
      )
      .returning({ id: schema.users.id, sourceId: schema.users.sourceId });
    for (const row of rows) {
      idBySourceId.set(row.sourceId, row.id);
    }
  }
  return idBySourceId;
}

type InsertedMeeting = Readonly<{ id: string; organizationId: string }>;

async function insertMeetings(
  transaction: Transaction,
  meetings: DataSet['meetings'],
  organizationIds: InsertedIds,
  userIds: InsertedIds,
): Promise<ReadonlyMap<string, InsertedMeeting>> {
  const meetingBySourceId = new Map<string, InsertedMeeting>();
  for (const batch of inBatches(meetings, INSERT_BATCH_SIZE)) {
    const rows = await transaction
      .insert(schema.meetings)
      .values(
        batch.map((meeting) => ({
          organizationId: requireId(
            organizationIds,
            meeting.organizationSourceId,
          ),
          sourceId: meeting.sourceId,
          title: meeting.title,
          startedAt: meeting.startedAt,
          durationMinutes: meeting.durationMinutes,
          ownerId: requireId(userIds, meeting.ownerSourceId),
          languages: [...meeting.languages],
          source: meeting.source,
        })),
      )
      .returning({
        id: schema.meetings.id,
        organizationId: schema.meetings.organizationId,
        sourceId: schema.meetings.sourceId,
      });
    for (const row of rows) {
      meetingBySourceId.set(row.sourceId, {
        id: row.id,
        organizationId: row.organizationId,
      });
    }
  }
  return meetingBySourceId;
}

function requireMeeting(
  insertedMeetings: ReadonlyMap<string, InsertedMeeting>,
  meetingSourceId: string,
): InsertedMeeting {
  const meeting = insertedMeetings.get(meetingSourceId);
  if (meeting === undefined) {
    throw new Error('A meeting row was not inserted.');
  }
  return meeting;
}

async function insertMeetingContents(
  transaction: Transaction,
  loaded: LoadedData,
  insertedMeetings: ReadonlyMap<string, InsertedMeeting>,
  userIds: InsertedIds,
): Promise<void> {
  const participantRows = [];
  const externalParticipantRows = [];
  const shareRows = [];
  const turnRows = [];
  for (const meeting of loaded.dataSet.meetings) {
    const { id: meetingId, organizationId } = requireMeeting(
      insertedMeetings,
      meeting.sourceId,
    );
    for (const sourceId of meeting.participantSourceIds) {
      participantRows.push({
        organizationId,
        meetingId,
        userId: requireId(userIds, sourceId),
      });
    }
    for (const external of meeting.externalParticipants) {
      externalParticipantRows.push({ organizationId, meetingId, ...external });
    }
    for (const sourceId of meeting.sharedWithSourceIds) {
      shareRows.push({
        organizationId,
        meetingId,
        userId: requireId(userIds, sourceId),
      });
    }
    for (const turn of loaded.transcriptTurns.get(meeting.sourceId) ?? []) {
      turnRows.push({ organizationId, meetingId, ...turn });
    }
  }

  for (const batch of inBatches(participantRows, INSERT_BATCH_SIZE)) {
    await transaction.insert(schema.meetingParticipants).values(batch);
  }
  for (const batch of inBatches(externalParticipantRows, INSERT_BATCH_SIZE)) {
    await transaction.insert(schema.meetingExternalParticipants).values(batch);
  }
  for (const batch of inBatches(shareRows, INSERT_BATCH_SIZE)) {
    await transaction.insert(schema.meetingShares).values(batch);
  }
  for (const batch of inBatches(turnRows, INSERT_BATCH_SIZE)) {
    await transaction.insert(schema.transcriptTurns).values(batch);
  }
}

// The payload is the output document, without the `simulate` marker.
async function insertRecordedResults(
  transaction: Transaction,
  loaded: LoadedData,
  insertedMeetings: ReadonlyMap<string, InsertedMeeting>,
): Promise<void> {
  const rows = [...loaded.recordedResults].map(([meetingSourceId, result]) => {
    const { id: meetingId, organizationId } = requireMeeting(
      insertedMeetings,
      meetingSourceId,
    );
    return {
      organizationId,
      meetingId,
      payload: result.output,
      failFirstAttempt: result.failFirstAttempt,
    };
  });
  for (const batch of inBatches(rows, INSERT_BATCH_SIZE)) {
    await transaction.insert(schema.recordedExtractions).values(batch);
  }
}

// Organizations, users, meetings, then what hangs from the meetings.
async function insertLoadedData(
  transaction: Transaction,
  source: DataSourceKind,
  loaded: LoadedData,
  passwordHash: string,
): Promise<LoadSummary> {
  const { dataSet } = loaded;
  const organizationIds = await insertOrganizations(
    transaction,
    dataSet.organizations,
  );
  const userIds = await insertUsers(
    transaction,
    dataSet.users,
    organizationIds,
    passwordHash,
  );
  const insertedMeetings = await insertMeetings(
    transaction,
    dataSet.meetings,
    organizationIds,
    userIds,
  );
  await insertMeetingContents(transaction, loaded, insertedMeetings, userIds);

  await insertRecordedResults(transaction, loaded, insertedMeetings);

  await transaction.insert(schema.dataLoads).values({ source });
  return {
    source,
    organizationCount: dataSet.organizations.length,
    userCount: dataSet.users.length,
  };
}

// The parsing checked that every reference names a row of the files.
function requireId(ids: InsertedIds, sourceId: string): string {
  const id = ids.get(sourceId);
  if (id === undefined) {
    throw new Error('A row names a source id that was not inserted.');
  }
  return id;
}

async function readAndParseSource(
  sourceKind: DataSourceKind,
  dataDir: string,
): Promise<{ source: DataSourceKind; loaded: LoadedData }> {
  const directory = directoryOfSource(sourceKind, dataDir);
  return { source: sourceKind, loaded: await readDataSet(directory) };
}

async function hasLoadedData(transaction: Transaction): Promise<boolean> {
  const loads = await transaction
    .select({ id: schema.dataLoads.id })
    .from(schema.dataLoads)
    .limit(1);
  const organizations = await transaction
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .limit(1);
  return loads.length > 0 || organizations.length > 0;
}

// AUTH-R1: the files are read and checked, then the password is hashed once,
// before any transaction opens; the hash is shared by every loaded user. The
// password is never logged.
async function prepareLoad(
  sourceKind: DataSourceKind,
  dataDir: string,
  demoPassword: string,
): Promise<{
  source: DataSourceKind;
  loaded: LoadedData;
  passwordHash: string;
}> {
  const { source, loaded } = await readAndParseSource(sourceKind, dataDir);
  return { source, loaded, passwordHash: await hash(demoPassword) };
}

// BASE-R3, BASE-R4, BASE-R6: the files are read and checked before the
// transaction opens, so a bad file writes nothing.
export async function seedDatabase(
  db: Database,
  sourceKind: DataSourceKind,
  dataDir: string,
  demoPassword: string = DEFAULT_SEED_DEMO_PASSWORD,
): Promise<LoadSummary> {
  const { source, loaded, passwordHash } = await prepareLoad(
    sourceKind,
    dataDir,
    demoPassword,
  );
  return db.transaction(async (transaction) => {
    if (await hasLoadedData(transaction)) {
      throw new DatabaseAlreadyLoadedError();
    }
    return insertLoadedData(transaction, source, loaded, passwordHash);
  });
}

// Every table of the schema module, so a new table is emptied without a
// change here.
const allTables = Object.values(schema).filter((exported) =>
  is(exported, PgTable),
);

async function truncateAllTables(transaction: Transaction): Promise<void> {
  const tableNames = sql.join(
    allTables.map((table) => sql.identifier(getTableName(table))),
    sql`, `,
  );
  await transaction.execute(sql`truncate table ${tableNames}`);
}

// BASE-R5, BASE-R6: validates the files before emptying anything.
export async function resetDatabase(
  db: Database,
  sourceKind: DataSourceKind,
  dataDir: string,
  demoPassword: string = DEFAULT_SEED_DEMO_PASSWORD,
): Promise<LoadSummary> {
  const { source, loaded, passwordHash } = await prepareLoad(
    sourceKind,
    dataDir,
    demoPassword,
  );
  return db.transaction(async (transaction) => {
    await truncateAllTables(transaction);
    return insertLoadedData(transaction, source, loaded, passwordHash);
  });
}

const loadedSourceSchema = z.enum(['sample', 'data']);

export async function readLoadedSource(
  db: Database,
): Promise<{ source: DataSourceKind; loadedAt: Date } | null> {
  const [load] = await db
    .select({
      source: schema.dataLoads.source,
      loadedAt: schema.dataLoads.loadedAt,
    })
    .from(schema.dataLoads)
    .limit(1);
  if (load === undefined) {
    return null;
  }
  return {
    source: loadedSourceSchema.parse(load.source),
    loadedAt: load.loadedAt,
  };
}

// BASE-Q1: the migrations are applied by the caller.
export async function runDemoLoad(
  db: Database,
  sourceKind: DataSourceKind,
  dataDir: string,
  demoPassword: string = DEFAULT_SEED_DEMO_PASSWORD,
): Promise<DemoLoadStep> {
  const loaded = await readLoadedSource(db);
  const step = chooseDemoLoadStep(loaded?.source ?? null, sourceKind);
  if (step === 'refuse') {
    throw new DemoLoadRefusedError();
  }
  if (step === 'seed') {
    await seedDatabase(db, sourceKind, dataDir, demoPassword);
  } else if (step === 'reset') {
    await resetDatabase(db, sourceKind, dataDir, demoPassword);
  }
  return step;
}
