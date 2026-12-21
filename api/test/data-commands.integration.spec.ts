import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { countRows, snapshotDatabase } from './helpers/database-snapshot.js';
import { runCommand } from './helpers/run-command.js';
import {
  inventedDataFiles,
  type DataFileContents,
} from './helpers/temp-data-dir.js';
import { createTestResources } from './helpers/test-resources.js';

const MARKED_VALUE = 'MARKED-VALUE-7f3a';
const COMMAND_TEST_TIMEOUT_MS = 90_000;
const UNDEFINED_TABLE_SQLSTATE = '42P01';

const filesWithInvalidEmail: DataFileContents = {
  organizations: inventedDataFiles.organizations,
  users: inventedDataFiles.users.map((user, position) =>
    position === 2 ? { ...user, email: MARKED_VALUE } : user,
  ),
};

const emptyTables = { organizations: 0, users: 0, dataLoads: 0 };
const sampleTables = { organizations: 2, users: 6, dataLoads: 1 };

describe('data commands', () => {
  const resources = createTestResources();

  afterEach(async () => {
    await resources.release();
  });

  async function missingDataDir(): Promise<string> {
    return join(await resources.dataDir(null), 'missing');
  }

  it(
    'BASE-R3: the seed command of the sample loads the sample data and exits 0, even when DATA_DIR holds data files',
    async () => {
      const database = await resources.migratedDatabase();

      const result = await runCommand('seed', ['sample'], {
        databaseUrl: database.url,
        dataDir: await resources.dataDir(inventedDataFiles),
      });

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).toBe(0);
      expect(await countRows(database.db)).toEqual(sampleTables);
      const snapshot = await snapshotDatabase(database.db);
      expect(snapshot.dataLoads[0]?.source).toBe('sample');
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'BASE-R3: the seed command of the data loads the files of DATA_DIR and exits 0',
    async () => {
      const database = await resources.migratedDatabase();

      const result = await runCommand('seed', ['data'], {
        databaseUrl: database.url,
        dataDir: await resources.dataDir(inventedDataFiles),
      });

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).toBe(0);
      const snapshot = await snapshotDatabase(database.db);
      expect(snapshot.organizations.map((row) => row.sourceId)).toEqual([
        'org-test-delta',
        'org-test-gamma',
      ]);
      expect(snapshot.dataLoads[0]?.source).toBe('data');
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'BASE-R3: the seed command of the data names organizations.json, loads nothing and exits non-zero when DATA_DIR does not exist',
    async () => {
      const database = await resources.migratedDatabase();

      const result = await runCommand('seed', ['data'], {
        databaseUrl: database.url,
        dataDir: await missingDataDir(),
      });

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr).toContain('organizations.json');
      expect(await countRows(database.db)).toEqual(emptyTables);
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it.each([
    ['seed', 'no source name', []],
    ['seed', 'an unknown source name', [MARKED_VALUE]],
    ['seed', 'two source names', ['sample', 'data']],
    ['reset', 'no source name', []],
    ['reset', 'an unknown source name', [MARKED_VALUE]],
    ['reset', 'two source names', ['data', 'sample']],
  ] as const)(
    'BASE-R3: the %s command given %s names the two sources, loads nothing and exits non-zero',
    async (command, _case, commandArguments) => {
      const database = await resources.migratedDatabase();

      const result = await runCommand(command, commandArguments, {
        databaseUrl: database.url,
        dataDir: await resources.dataDir(inventedDataFiles),
      });

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr).toContain('sample');
      expect(result.stderr).toContain('data');
      expect(result.stderr).not.toContain(MARKED_VALUE);
      expect(result.stdout).not.toContain(MARKED_VALUE);
      expect(await countRows(database.db)).toEqual(emptyTables);
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it.each([
    ['no source name', []],
    ['an unknown source name', [MARKED_VALUE]],
    ['two source names', ['sample', 'data']],
  ] as const)(
    'BASE-R3: the demo-load command given %s names the two sources, creates no table and exits non-zero',
    async (_case, commandArguments) => {
      const database = await resources.emptyDatabase();

      const result = await runCommand('demo-load', commandArguments, {
        databaseUrl: database.url,
        dataDir: await resources.dataDir(inventedDataFiles),
      });

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr).toContain('sample');
      expect(result.stderr).toContain('data');
      expect(result.stderr).not.toContain(MARKED_VALUE);
      expect(result.stdout).not.toContain(MARKED_VALUE);
      const tables = await database.db.execute(
        sql`select table_name from information_schema.tables where table_schema = 'public'`,
      );
      expect(tables.rows).toEqual([]);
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
      const first = await runCommand('seed', ['sample'], environment);
      expect(first.exitCode).toBe(0);

      const second = await runCommand('seed', ['sample'], environment);

      expect(second.timedOut).toBe(false);
      expect(second.exitCode).not.toBe(0);
      expect(second.stderr).toContain('reset');
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'BASE-R5: the reset command reloads the named source and exits 0',
    async () => {
      const database = await resources.migratedDatabase();
      const environment = {
        databaseUrl: database.url,
        dataDir: await missingDataDir(),
      };
      const seeded = await runCommand('seed', ['sample'], environment);
      expect(seeded.exitCode).toBe(0);
      const before = await snapshotDatabase(database.db);

      const result = await runCommand('reset', ['sample'], environment);

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).toBe(0);
      expect(await countRows(database.db)).toEqual(sampleTables);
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
    'BASE-R5: the reset command of the data keeps the loaded database and exits non-zero when DATA_DIR does not exist',
    async () => {
      const database = await resources.migratedDatabase();
      const environment = {
        databaseUrl: database.url,
        dataDir: await missingDataDir(),
      };
      const seeded = await runCommand('seed', ['sample'], environment);
      expect(seeded.exitCode).toBe(0);
      const before = await snapshotDatabase(database.db);

      const result = await runCommand('reset', ['data'], environment);

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr).toContain('organizations.json');
      expect(await snapshotDatabase(database.db)).toEqual(before);
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'BASE-R6: the seed command names the file and the field of an invalid file, without its value',
    async () => {
      const database = await resources.migratedDatabase();

      const result = await runCommand('seed', ['data'], {
        databaseUrl: database.url,
        dataDir: await resources.dataDir(filesWithInvalidEmail),
      });

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr).toContain('users.json');
      expect(result.stderr).toContain('[2].email');
      expect(result.stderr).not.toContain(MARKED_VALUE);
      expect(result.stdout).not.toContain(MARKED_VALUE);
      expect(await countRows(database.db)).toEqual(emptyTables);
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'BASE-Q1: the demo-load command applies the migrations and seeds an empty database, then does nothing on a second run',
    async () => {
      const database = await resources.emptyDatabase();
      const environment = {
        databaseUrl: database.url,
        dataDir: await missingDataDir(),
      };

      const first = await runCommand('demo-load', ['sample'], environment);

      expect(first.timedOut).toBe(false);
      expect(first.exitCode).toBe(0);
      expect(first.stdout).toContain('seed');
      expect(await countRows(database.db)).toEqual(sampleTables);
      const afterFirst = await snapshotDatabase(database.db);

      const second = await runCommand('demo-load', ['sample'], environment);

      expect(second.timedOut).toBe(false);
      expect(second.exitCode).toBe(0);
      expect(second.stdout).toContain('none');
      expect(await snapshotDatabase(database.db)).toEqual(afterFirst);
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'BASE-Q1: the demo-load command of the data names organizations.json and exits non-zero when DATA_DIR does not exist, without loading the sample',
    async () => {
      const database = await resources.emptyDatabase();

      const result = await runCommand('demo-load', ['data'], {
        databaseUrl: database.url,
        dataDir: await missingDataDir(),
      });

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr).toContain('organizations.json');
      expect(await countRows(database.db)).toEqual(emptyTables);
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'BASE-Q1: the demo-load command of the sample refuses a database loaded from DATA_DIR, says to use reset and exits non-zero',
    async () => {
      const database = await resources.migratedDatabase();
      const environment = {
        databaseUrl: database.url,
        dataDir: await resources.dataDir(inventedDataFiles),
      };
      const seeded = await runCommand('seed', ['data'], environment);
      expect(seeded.exitCode).toBe(0);
      const before = await snapshotDatabase(database.db);

      const result = await runCommand('demo-load', ['sample'], environment);

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr).toContain('reset:sample');
      expect(await snapshotDatabase(database.db)).toEqual(before);
    },
    COMMAND_TEST_TIMEOUT_MS,
  );

  it(
    'a command that fails in the database prints the code of the database error',
    async () => {
      const database = await resources.emptyDatabase();

      const result = await runCommand('seed', ['sample'], {
        databaseUrl: database.url,
        dataDir: await missingDataDir(),
      });

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr).toContain(UNDEFINED_TABLE_SQLSTATE);
    },
    COMMAND_TEST_TIMEOUT_MS,
  );
});
