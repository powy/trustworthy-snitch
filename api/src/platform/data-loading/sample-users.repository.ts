import { eq } from 'drizzle-orm';
import type { Database } from '../../core/database/database.js';
import { organizations, users } from '../../db/schema.js';

export type SampleUser = Readonly<{
  name: string;
  email: string;
  organizationName: string;
}>;

// French alphabetical order (an accented letter sorts with its base letter),
// which the database collation may not give.
const frenchCollator = new Intl.Collator('fr');

function compareSampleUsers(first: SampleUser, second: SampleUser): number {
  return (
    frenchCollator.compare(first.organizationName, second.organizationName) ||
    frenchCollator.compare(first.name, second.name) ||
    frenchCollator.compare(first.email, second.email)
  );
}

// AUTH-Q2: every loaded user, by organization name then user name. The caller
// asks only when the loaded source is the sample data.
export async function listSampleUsers(
  db: Database,
): Promise<readonly SampleUser[]> {
  const rows = await db
    .select({
      name: users.name,
      email: users.email,
      organizationName: organizations.name,
    })
    .from(users)
    .innerJoin(organizations, eq(users.organizationId, organizations.id));
  return rows.toSorted(compareSampleUsers);
}
