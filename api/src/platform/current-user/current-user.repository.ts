import type { Database } from '../../core/database/database.js';
import type { CurrentUser } from './current-user.js';

export function findCurrentUser(
  _db: Database,
  _userId: string,
): Promise<CurrentUser | null> {
  throw new Error('not implemented');
}
