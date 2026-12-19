import type { Database } from './database.js';

export function applyMigrations(_db: Database): Promise<void> {
  return Promise.reject(new Error('not implemented'));
}
