import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../../core/database/database.js';
import { users } from '../../db/schema.js';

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
