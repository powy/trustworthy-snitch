import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { connectDatabase } from '../../src/core/database/database.js';
import type { Database } from '../../src/core/database/database.js';
import { applyMigrations } from '../../src/core/database/migrations.js';

export type TestDatabase = {
  readonly url: string;
  readonly db: Database;
  readonly drop: () => Promise<void>;
};

// The one read of DATABASE_URL in the tests: the server the test databases are
// created on.
export function testServerUrl(): string {
  const url = process.env.DATABASE_URL;
  if (url === undefined || url === '') {
    throw new Error(
      'DATABASE_URL is not set: the integration tests need a PostgreSQL server that lets them create databases',
    );
  }
  return url;
}

async function runOnServer(statement: string): Promise<void> {
  const client = new pg.Client({ connectionString: testServerUrl() });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

// A database of its own, so that test files can run in parallel.
export async function createEmptyTestDatabase(): Promise<TestDatabase> {
  const name = `snitch_test_${randomBytes(6).toString('hex')}`;
  await runOnServer(`CREATE DATABASE ${name}`);
  const databaseUrl = new URL(testServerUrl());
  databaseUrl.pathname = `/${name}`;
  const url = databaseUrl.toString();
  const connection = connectDatabase(url);
  return {
    url,
    db: connection.db,
    drop: async () => {
      await connection.close();
      await runOnServer(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    },
  };
}

export async function createMigratedTestDatabase(): Promise<TestDatabase> {
  const database = await createEmptyTestDatabase();
  try {
    await applyMigrations(database.db);
  } catch (error) {
    await database.drop();
    throw error;
  }
  return database;
}
