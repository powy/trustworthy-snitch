import { fileURLToPath } from 'node:url';
import type { Database } from '../../core/database/database.js';
import type { DataSet, DataSourceKind } from './data-files.js';
import type { DemoLoadStep } from './data-source.js';

// api/src/platform/data-loading and api/dist/platform/data-loading are at the
// same depth: four levels up is the repository root.
export const SAMPLE_DATA_DIR: string = fileURLToPath(
  new URL('../../../../sample-data/', import.meta.url),
);

export const MAX_DATA_FILE_BYTES = 10 * 1024 * 1024;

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

export function resolveDataSource(
  _dataDir: string,
): Promise<{ kind: DataSourceKind; directory: string }> {
  return Promise.reject(new Error('not implemented'));
}

export function readDataSet(_directory: string): Promise<DataSet> {
  return Promise.reject(new Error('not implemented'));
}

export function seedDatabase(
  _db: Database,
  _dataDir: string,
): Promise<LoadSummary> {
  return Promise.reject(new Error('not implemented'));
}

export function resetDatabase(
  _db: Database,
  _dataDir: string,
): Promise<LoadSummary> {
  return Promise.reject(new Error('not implemented'));
}

export function readLoadedSource(
  _db: Database,
): Promise<{ source: DataSourceKind; loadedAt: Date } | null> {
  return Promise.reject(new Error('not implemented'));
}

export function runDemoLoad(
  _db: Database,
  _dataDir: string,
): Promise<DemoLoadStep> {
  return Promise.reject(new Error('not implemented'));
}
