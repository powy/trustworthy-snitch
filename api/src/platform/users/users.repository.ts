import type { Database } from '../../core/database/database.js';

export type SelectableUser = Readonly<{
  id: string;
  name: string;
  title: string | null;
  role: 'admin' | 'member';
  organizationName: string;
}>;

export function listSelectableUsers(
  _db: Database,
): Promise<readonly SelectableUser[]> {
  throw new Error('not implemented');
}
