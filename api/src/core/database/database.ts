import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from '../../db/schema.js';

export type Database = NodePgDatabase<typeof schema>;

export type DatabaseConnection = {
  readonly db: Database;
  close(): Promise<void>;
};

// Only the name and the SQLSTATE code: the message may hold the host or the
// credentials of the connection.
function describeIdleError(error: Error): string {
  const code = 'code' in error ? String(error.code) : 'none';
  return `idle database connection failed: ${error.name} (code ${code})\n`;
}

// A pool: it connects on the first query. An idle client that fails emits
// 'error' on the pool: without a listener it would stop the process.
export function connectDatabase(databaseUrl: string): DatabaseConnection {
  const pool = new Pool({ connectionString: databaseUrl });
  pool.on('error', (error) => {
    process.stderr.write(describeIdleError(error));
  });
  const db = drizzle({ client: pool, schema });
  return { db, close: () => pool.end() };
}
