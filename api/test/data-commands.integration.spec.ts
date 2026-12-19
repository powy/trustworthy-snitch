import { join } from 'node:path';
import { countRows, snapshotDatabase } from './helpers/database-snapshot.js';
import { runCommand } from './helpers/run-command.js';
import {
  inventedDataFiles,
  type DataFileContents,
} from './helpers/temp-data-dir.js';
import { createTestResources } from './helpers/test-resources.js';

const MARKED_VALUE = 'MARKED-VALUE-7f3a';
const COMMAND_TEST_TIMEOUT_MS = 90_000;

const filesWithInvalidEmail: DataFileContents = {
  organizations: inventedDataFiles.organizations,
  users: inventedDataFiles.users.map((user, position) =>
    position === 2 ? { ...user, email: MARKED_VALUE } : user,
  ),
};

describe('data commands', () => {
  const resources = createTestResources();

  afterEach(async () => {
    await resources.release();
  });

  async function missingDataDir(): Promise<string> {
    return join(await resources.dataDir(null), 'missing');
  }

  it(
    'BASE-R3: the seed command loads the data source and exits 0',
    async () => {
      const database = await resources.migratedDatabase();

      const result = await runCommand('seed', {
        databaseUrl: database.url,
        dataDir: await missingDataDir(),
      });

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).toBe(0);
      expect((await snapshotDatabase(database.db)).organizations).toHaveLength(
        2,
      );
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'BASE-R4: the seed command refuses a loaded database, says to use reset and exits non-zero',
    async () => {
      const database = await resources.migratedDatabase();
      const environment = {
        databaseUrl: database.url,
        dataDir: await missingDataDir(),
      };
      const first = await runCommand('seed', environment);
      expect(first.exitCode).toBe(0);

      const second = await runCommand('seed', environment);

      expect(second.timedOut).toBe(false);
      expect(second.exitCode).not.toBe(0);
      expect(second.stderr).toContain('reset');
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'BASE-R5: the reset command reloads the data source and exits 0',
    async () => {
      const database = await resources.migratedDatabase();
      const environment = {
        databaseUrl: database.url,
        dataDir: await missingDataDir(),
      };
      const seeded = await runCommand('seed', environment);
      expect(seeded.exitCode).toBe(0);
      const before = await snapshotDatabase(database.db);

      const result = await runCommand('reset', environment);

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).toBe(0);
      expect(await countRows(database.db)).toEqual({
        organizations: 2,
        users: 6,
        dataLoads: 1,
      });
      const after = await snapshotDatabase(database.db);
      expect(after.dataLoads.map((row) => row.id)).not.toEqual(
        before.dataLoads.map((row) => row.id),
      );
      const idsBefore = new Set(before.organizations.map((row) => row.id));
      expect(
        after.organizations.filter((row) => idsBefore.has(row.id)),
      ).toEqual([]);
      expect(after.organizations.map((row) => row.sourceId).sort()).toEqual(
        before.organizations.map((row) => row.sourceId).sort(),
      );
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'BASE-R6: the seed command names the file and the field of an invalid file, without its value',
    async () => {
      const database = await resources.migratedDatabase();

      const result = await runCommand('seed', {
        databaseUrl: database.url,
        dataDir: await resources.dataDir(filesWithInvalidEmail),
      });

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr).toContain('users.json');
      expect(result.stderr).toContain('[2].email');
      expect(result.stderr).not.toContain(MARKED_VALUE);
      expect(result.stdout).not.toContain(MARKED_VALUE);
      expect(await countRows(database.db)).toEqual({
        organizations: 0,
        users: 0,
        dataLoads: 0,
      });
    },
    COMMAND_TEST_TIMEOUT_MS,
  );
});
