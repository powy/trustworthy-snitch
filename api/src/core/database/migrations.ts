import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Database } from './database.js';

// api/src/core/database and api/dist/core/database are at the same depth:
// three levels up is api/, which holds the generated drizzle/ folder.
const MIGRATIONS_FOLDER = new URL('../../../drizzle/', import.meta.url);

export function applyMigrations(db: Database): Promise<void> {
  return migrate(db, { migrationsFolder: MIGRATIONS_FOLDER.pathname });
}
