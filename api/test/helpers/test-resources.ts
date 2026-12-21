import { createTempDataDir } from './temp-data-dir.js';
import type { DataFileContents } from './temp-data-dir.js';
import {
  createEmptyTestDatabase,
  createMigratedTestDatabase,
  type TestDatabase,
} from './test-database.js';

// Databases and folders opened by a test, released together after it.
export function createTestResources() {
  const databases: TestDatabase[] = [];
  const removers: Array<() => Promise<void>> = [];
  return {
    async emptyDatabase(): Promise<TestDatabase> {
      const database = await createEmptyTestDatabase();
      databases.push(database);
      return database;
    },
    async migratedDatabase(): Promise<TestDatabase> {
      const database = await createMigratedTestDatabase();
      databases.push(database);
      return database;
    },
    async dataDir(files: DataFileContents | null): Promise<string> {
      const dir = await createTempDataDir(files);
      removers.push(() => dir.remove());
      return dir.path;
    },
    async release(): Promise<void> {
      await Promise.all(databases.splice(0).map((database) => database.drop()));
      await Promise.all(removers.splice(0).map((remove) => remove()));
    },
  };
}
