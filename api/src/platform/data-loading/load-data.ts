import { readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getTableName, is, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import type { Database } from '../../core/database/database.js';
import * as schema from '../../db/schema.js';
import {
  DataFileError,
  parseDataFiles,
  type DataSet,
  type DataSourceKind,
} from './data-files.js';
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
// A statement takes at most 65535 parameters; users have 6 columns to write.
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

function isMissingFileError(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    (error.code === 'ENOENT' || error.code === 'ENOTDIR')
  );
}

// BASE-R3, BASE-D8: each source has its own folder, and DATA_DIR is never
// looked at for the sample.
function directoryOfSource(
  sourceKind: DataSourceKind,
  dataDir: string,
): string {
  return sourceKind === 'data' ? resolve(dataDir) : SAMPLE_DATA_DIR;
}

async function readDataFile(
  directory: string,
  fileName: string,
): Promise<string> {
  const path = join(directory, fileName);
  try {
    const { size } = await stat(path);
    if (size > MAX_DATA_FILE_BYTES) {
      throw new DataFileError(
        fileName,
        null,
        `is larger than ${MAX_DATA_FILE_BYTES} bytes`,
      );
    }
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error instanceof DataFileError) {
      throw error;
    }
    if (isMissingFileError(error)) {
      throw new DataFileError(fileName, null, 'was not found');
    }
    throw new DataFileError(fileName, null, 'cannot be read');
  }
}

export async function readDataSet(directory: string): Promise<DataSet> {
  const organizationsJson = await readDataFile(directory, ORGANIZATIONS_FILE);
  const usersJson = await readDataFile(directory, USERS_FILE);
  return parseDataFiles({ organizationsJson, usersJson });
}

function inBatches<Item>(items: readonly Item[], batchSize: number): Item[][] {
  const batches: Item[][] = [];
  for (let start = 0; start < items.length; start += batchSize) {
    batches.push(items.slice(start, start + batchSize));
  }
  return batches;
}

async function insertDataSet(
  transaction: Transaction,
  source: DataSourceKind,
  dataSet: DataSet,
): Promise<LoadSummary> {
  const organizationIdBySourceId = new Map<string, string>();
  for (const batch of inBatches(dataSet.organizations, INSERT_BATCH_SIZE)) {
    const rows = await transaction
      .insert(schema.organizations)
      .values(batch)
      .returning({
        id: schema.organizations.id,
        sourceId: schema.organizations.sourceId,
      });
    for (const row of rows) {
      organizationIdBySourceId.set(row.sourceId, row.id);
    }
  }

  for (const batch of inBatches(dataSet.users, INSERT_BATCH_SIZE)) {
    await transaction.insert(schema.users).values(
      batch.map((user) => ({
        sourceId: user.sourceId,
        organizationId: requireOrganizationId(
          organizationIdBySourceId,
          user.organizationSourceId,
        ),
        name: user.name,
        email: user.email,
        title: user.title,
        role: user.role,
      })),
    );
  }

  await transaction.insert(schema.dataLoads).values({ source });
  return {
    source,
    organizationCount: dataSet.organizations.length,
    userCount: dataSet.users.length,
  };
}

// parseDataFiles checked that every user names an organization of the file.
function requireOrganizationId(
  organizationIdBySourceId: ReadonlyMap<string, string>,
  organizationSourceId: string,
): string {
  const organizationId = organizationIdBySourceId.get(organizationSourceId);
  if (organizationId === undefined) {
    throw new Error('A user names an organization that was not inserted.');
  }
  return organizationId;
}

async function readAndParseSource(
  sourceKind: DataSourceKind,
  dataDir: string,
): Promise<{ source: DataSourceKind; dataSet: DataSet }> {
  const directory = directoryOfSource(sourceKind, dataDir);
  return { source: sourceKind, dataSet: await readDataSet(directory) };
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

// BASE-R3, BASE-R4, BASE-R6: the files are read and checked before the
// transaction opens, so a bad file writes nothing.
export async function seedDatabase(
  db: Database,
  sourceKind: DataSourceKind,
  dataDir: string,
): Promise<LoadSummary> {
  const { source, dataSet } = await readAndParseSource(sourceKind, dataDir);
  return db.transaction(async (transaction) => {
    if (await hasLoadedData(transaction)) {
      throw new DatabaseAlreadyLoadedError();
    }
    return insertDataSet(transaction, source, dataSet);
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
): Promise<LoadSummary> {
  const { source, dataSet } = await readAndParseSource(sourceKind, dataDir);
  return db.transaction(async (transaction) => {
    await truncateAllTables(transaction);
    return insertDataSet(transaction, source, dataSet);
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
): Promise<DemoLoadStep> {
  const loaded = await readLoadedSource(db);
  const step = chooseDemoLoadStep(loaded?.source ?? null, sourceKind);
  if (step === 'refuse') {
    throw new DemoLoadRefusedError();
  }
  if (step === 'seed') {
    await seedDatabase(db, sourceKind, dataDir);
  } else if (step === 'reset') {
    await resetDatabase(db, sourceKind, dataDir);
  }
  return step;
}
