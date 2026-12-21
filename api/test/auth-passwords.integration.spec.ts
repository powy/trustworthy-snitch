import { join } from 'node:path';
import { verify } from '@node-rs/argon2';
import { users } from '../src/db/schema.js';
import {
  resetDatabase,
  seedDatabase,
} from '../src/platform/data-loading/load-data.js';
import type { Database } from '../src/core/database/database.js';
import { runCommand } from './helpers/run-command.js';
import { DEMO_PASSWORD } from './helpers/session-fixtures.js';
import { inventedDataFiles } from './helpers/temp-data-dir.js';
import { createTestResources } from './helpers/test-resources.js';

const COMMAND_TEST_TIMEOUT_MS = 90_000;
const ARGON2ID_PREFIX = '$argon2id$';

async function allUsers(db: Database) {
  const rows = await db.select().from(users);
  expect(rows.length).toBeGreaterThan(0);
  return rows;
}

describe('the passwords given at loading', () => {
  const resources = createTestResources();

  afterEach(async () => {
    await resources.release();
  });

  async function missingDataDir(): Promise<string> {
    return join(await resources.dataDir(null), 'missing');
  }

  it('AUTH-R1: seed gives every loaded user an argon2id hash of the demo password', async () => {
    const database = await resources.migratedDatabase();
    await seedDatabase(database.db, 'sample', await missingDataDir());

    for (const user of await allUsers(database.db)) {
      expect(user.passwordHash, user.sourceId).toEqual(
        expect.stringMatching(/^\$argon2id\$/),
      );
      const passwordHash = user.passwordHash ?? '';
      expect(passwordHash).not.toBe(DEMO_PASSWORD);
      expect(await verify(passwordHash, DEMO_PASSWORD), user.sourceId).toBe(
        true,
      );
    }
  });

  it('AUTH-R1: seed with a given password hashes that password and not the default', async () => {
    const database = await resources.migratedDatabase();
    await seedDatabase(
      database.db,
      'sample',
      await missingDataDir(),
      'another-pass',
    );

    for (const user of await allUsers(database.db)) {
      const passwordHash = user.passwordHash ?? '';
      expect(passwordHash.startsWith(ARGON2ID_PREFIX), user.sourceId).toBe(
        true,
      );
      expect(await verify(passwordHash, 'another-pass'), user.sourceId).toBe(
        true,
      );
      expect(await verify(passwordHash, DEMO_PASSWORD), user.sourceId).toBe(
        false,
      );
    }
  });

  it('AUTH-R1: reset gives every user the hash again, and no column holds the plain password', async () => {
    const database = await resources.migratedDatabase();
    const dataDir = await resources.dataDir(inventedDataFiles);
    await seedDatabase(database.db, 'data', dataDir);
    await database.db.update(users).set({ passwordHash: null });

    await resetDatabase(database.db, 'data', dataDir, 'reset-pass');

    for (const user of await allUsers(database.db)) {
      const passwordHash = user.passwordHash ?? '';
      expect(passwordHash.startsWith(ARGON2ID_PREFIX), user.sourceId).toBe(
        true,
      );
      expect(await verify(passwordHash, 'reset-pass'), user.sourceId).toBe(
        true,
      );
      for (const columnValue of Object.values(user)) {
        expect(String(columnValue)).not.toBe('reset-pass');
        expect(String(columnValue)).not.toContain('reset-pass');
      }
    }
  });

  it(
    'AUTH-R1: the seed command reads SEED_DEMO_PASSWORD and never prints it',
    async () => {
      const database = await resources.migratedDatabase();
      const commandPassword = 'command-secret-31';

      const result = await runCommand(
        'seed',
        ['sample'],
        { databaseUrl: database.url, dataDir: await missingDataDir() },
        { env: { SEED_DEMO_PASSWORD: commandPassword } },
      );

      expect(result.timedOut).toBe(false);
      expect(result.exitCode).toBe(0);
      for (const user of await allUsers(database.db)) {
        const passwordHash = user.passwordHash ?? '';
        expect(passwordHash.startsWith(ARGON2ID_PREFIX), user.sourceId).toBe(
          true,
        );
        expect(await verify(passwordHash, commandPassword), user.sourceId).toBe(
          true,
        );
      }
      expect(result.stdout).not.toContain(commandPassword);
      expect(result.stderr).not.toContain(commandPassword);
    },
    COMMAND_TEST_TIMEOUT_MS,
  );
});
