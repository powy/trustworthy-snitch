import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../../core/database/database.js';
import { organizations, users } from '../../db/schema.js';
import type { CurrentUser } from './current-user.js';

// Role and language are stored as text: they are parsed when read (rule 2).
const currentUserRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  title: z.string().nullable(),
  role: z.enum(['admin', 'member']),
  organizationId: z.string(),
  organizationName: z.string(),
  organizationLanguage: z.enum(['fr']),
});

export async function findCurrentUser(
  db: Database,
  userId: string,
): Promise<CurrentUser | null> {
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      title: users.title,
      role: users.role,
      organizationId: organizations.id,
      organizationName: organizations.name,
      organizationLanguage: organizations.language,
    })
    .from(users)
    .innerJoin(organizations, eq(users.organizationId, organizations.id))
    .where(eq(users.id, userId));
  const [row] = rows;
  if (row === undefined) {
    return null;
  }
  const parsed = currentUserRowSchema.parse(row);
  return {
    id: parsed.id,
    name: parsed.name,
    title: parsed.title,
    role: parsed.role,
    organization: {
      id: parsed.organizationId,
      name: parsed.organizationName,
      language: parsed.organizationLanguage,
    },
  };
}

export type UserCredentials = Readonly<{
  id: string;
  passwordHash: string | null;
}>;

// The email is compared as given: the caller lower-cases it, as stored.
export async function findUserCredentialsByEmail(
  db: Database,
  email: string,
): Promise<UserCredentials | null> {
  const [row] = await db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.email, email));
  return row ?? null;
}
