import { sql } from 'drizzle-orm';
import { applyMigrations } from '../src/core/database/migrations.js';
import { dataLoads, organizations, users } from '../src/db/schema.js';
import { countRows } from './helpers/database-snapshot.js';
import { runCommand } from './helpers/run-command.js';
import {
  createEmptyTestDatabase,
  createMigratedTestDatabase,
  type TestDatabase,
} from './helpers/test-database.js';

const UUID_V7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

async function tableNames(database: TestDatabase): Promise<string[]> {
  const result = await database.db.execute<{ table_name: string }>(
    sql`select table_name from information_schema.tables where table_schema = 'public'`,
  );
  return result.rows.map((row) => row.table_name);
}

// The SQLSTATE of the PostgreSQL error behind a failed statement.
async function failureCodeOf(statement: Promise<unknown>): Promise<unknown> {
  try {
    await statement;
  } catch (error) {
    let current: unknown = error;
    while (current instanceof Error) {
      if ('code' in current && typeof current.code === 'string') {
        return current.code;
      }
      current = current.cause;
    }
    return error;
  }
  return 'no error';
}

function onlyRow<Row>(rows: readonly Row[]): Row {
  const [row] = rows;
  if (row === undefined) {
    throw new Error('the insert returned no row');
  }
  return row;
}

const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';

describe('migrations', () => {
  const opened: TestDatabase[] = [];

  async function open(
    create: () => Promise<TestDatabase>,
  ): Promise<TestDatabase> {
    const database = await create();
    opened.push(database);
    return database;
  }

  afterEach(async () => {
    await Promise.all(opened.splice(0).map((database) => database.drop()));
  });

  it('BASE-R2: migrating an empty database creates every table and loads no row', async () => {
    const database = await open(createEmptyTestDatabase);

    await applyMigrations(database.db);

    expect(await tableNames(database)).toEqual(
      expect.arrayContaining(['organizations', 'users', 'data_loads']),
    );
    expect(await countRows(database.db)).toEqual({
      organizations: 0,
      users: 0,
      dataLoads: 0,
    });
  });

  it('BASE-R2: migrating twice changes nothing', async () => {
    const database = await open(createEmptyTestDatabase);
    await applyMigrations(database.db);
    const tablesAfterFirst = await tableNames(database);

    await expect(applyMigrations(database.db)).resolves.toBeUndefined();

    expect(await tableNames(database)).toEqual(tablesAfterFirst);
    expect(await countRows(database.db)).toEqual({
      organizations: 0,
      users: 0,
      dataLoads: 0,
    });
  });

  it('BASE-R2: the db:migrate command creates the tables of an empty database', async () => {
    const database = await open(createEmptyTestDatabase);

    const result = await runCommand('db-migrate', [], {
      databaseUrl: database.url,
      dataDir: './data',
    });

    expect(result.timedOut).toBe(false);
    expect(result.exitCode).toBe(0);
    expect(await tableNames(database)).toEqual(
      expect.arrayContaining(['organizations', 'users', 'data_loads']),
    );
    expect(await countRows(database.db)).toEqual({
      organizations: 0,
      users: 0,
      dataLoads: 0,
    });
  }, 60_000);

  it('BASE-R2: the tables enforce the constraints of the spec', async () => {
    const database = await open(createMigratedTestDatabase);
    const { db } = database;

    const organization = onlyRow(
      await db
        .insert(organizations)
        .values({ sourceId: 'org-c1', name: 'Entreprise Test Un' })
        .returning(),
    );
    const user = onlyRow(
      await db
        .insert(users)
        .values({
          organizationId: organization.id,
          sourceId: 'user-c1',
          name: 'Personne Test',
          email: 'personne@test-un.example',
          role: 'member',
        })
        .returning(),
    );
    const load = onlyRow(
      await db.insert(dataLoads).values({ source: 'sample' }).returning(),
    );

    expect(organization.id).toMatch(UUID_V7);
    expect(user.id).toMatch(UUID_V7);
    expect(load.id).toMatch(UUID_V7);
    expect(organization.language).toBe('fr');

    expect(
      await failureCodeOf(db.insert(dataLoads).values({ source: 'data' })),
    ).toBe(UNIQUE_VIOLATION);
    expect(
      await failureCodeOf(
        db.insert(users).values({
          organizationId: organization.id,
          sourceId: 'user-c2',
          name: 'Personne Deux',
          email: 'Personne.Deux@Test-Un.example',
          role: 'member',
        }),
      ),
    ).toBe(CHECK_VIOLATION);
    expect(
      await failureCodeOf(
        db.insert(users).values({
          organizationId: organization.id,
          sourceId: 'user-c3',
          name: 'Personne Trois',
          email: 'personne.trois@test-un.example',
          role: 'owner',
        }),
      ),
    ).toBe(CHECK_VIOLATION);
    expect(
      await failureCodeOf(
        db.insert(organizations).values({
          sourceId: 'org-c2',
          name: 'Entreprise Deux',
          language: 'en',
        }),
      ),
    ).toBe(CHECK_VIOLATION);
    expect(
      await failureCodeOf(
        db
          .insert(organizations)
          .values({ sourceId: 'org-c1', name: 'Entreprise Trois' }),
      ),
    ).toBe(UNIQUE_VIOLATION);
    expect(
      await failureCodeOf(
        db.insert(users).values({
          organizationId: organization.id,
          sourceId: 'user-c4',
          name: 'Personne Quatre',
          email: 'personne@test-un.example',
          role: 'member',
        }),
      ),
    ).toBe(UNIQUE_VIOLATION);
    expect(
      await failureCodeOf(
        db.insert(users).values({
          organizationId: organization.id,
          sourceId: 'user-c1',
          name: 'Personne Cinq',
          email: 'personne.cinq@test-un.example',
          role: 'member',
        }),
      ),
    ).toBe(UNIQUE_VIOLATION);
    expect(
      await failureCodeOf(
        db.insert(users).values({
          organizationId: '00000000-0000-4000-8000-000000000000',
          sourceId: 'user-c6',
          name: 'Personne Six',
          email: 'personne.six@test-un.example',
          role: 'member',
        }),
      ),
    ).toBe(FOREIGN_KEY_VIOLATION);
  });
});
