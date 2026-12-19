import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from '../../db/schema.js';

export type Database = NodePgDatabase<typeof schema>;

export type DatabaseConnection = {
  readonly db: Database;
  close(): Promise<void>;
};

// A pool: it connects on the first query.
export function connectDatabase(databaseUrl: string): DatabaseConnection {
  const pool = new Pool({ connectionString: databaseUrl });
  const db = drizzle({ client: pool, schema });
  return { db, close: () => pool.end() };
}
