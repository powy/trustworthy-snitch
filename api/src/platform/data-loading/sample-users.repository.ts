import { eq, exists } from 'drizzle-orm';
import type { Database } from '../../core/database/database.js';
import { dataLoads, organizations, users } from '../../db/schema.js';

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

// AUTH-Q2: the users of the sample data, by organization name then user name.
// The query itself answers nobody when the loaded source is not the sample:
// the route is public, so it must never list the users of real data.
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
    .innerJoin(organizations, eq(users.organizationId, organizations.id))
    .where(
      exists(
        db
          .select({ id: dataLoads.id })
          .from(dataLoads)
          .where(eq(dataLoads.source, 'sample')),
      ),
    );
  return rows.toSorted(compareSampleUsers);
}
