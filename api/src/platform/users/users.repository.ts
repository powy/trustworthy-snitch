import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../../core/database/database.js';
import { organizations, users } from '../../db/schema.js';

export type SelectableUser = Readonly<{
  id: string;
  name: string;
  title: string | null;
  role: 'admin' | 'member';
  organizationName: string;
}>;

// The role is stored as text: it is parsed when read (rule 2).
const selectableUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  title: z.string().nullable(),
  role: z.enum(['admin', 'member']),
  organizationName: z.string(),
});

// Ordered by organization name, then user name (BASE-R8). No email.
export async function listSelectableUsers(
  db: Database,
): Promise<readonly SelectableUser[]> {
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      title: users.title,
      role: users.role,
      organizationName: organizations.name,
    })
    .from(users)
    .innerJoin(organizations, eq(users.organizationId, organizations.id))
    .orderBy(asc(organizations.name), asc(users.name), asc(users.id));
  return rows.map((row) => selectableUserSchema.parse(row));
}

export type Colleague = Readonly<{
  id: string;
  name: string;
  title: string | null;
}>;

const colleagueSchema = z.object({
  id: z.string(),
  name: z.string(),
  title: z.string().nullable(),
});

// ITEM-R13: the users of an organization, the current user included, ordered
// by name then id. No email, no role.
export async function listColleagues(
  db: Database,
  organizationId: string,
): Promise<readonly Colleague[]> {
  const rows = await db
    .select({ id: users.id, name: users.name, title: users.title })
    .from(users)
    .where(eq(users.organizationId, organizationId))
    .orderBy(asc(users.name), asc(users.id));
  return rows.map((row) => colleagueSchema.parse(row));
}
