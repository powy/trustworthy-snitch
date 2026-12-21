import { dataLoads, organizations, users } from '../../src/db/schema.js';
import type { Database } from '../../src/core/database/database.js';

// Every row of every table, for before/after comparisons. Order is fixed.
export async function snapshotDatabase(db: Database) {
  return {
    organizations: (await db.select().from(organizations)).sort((a, b) =>
      a.sourceId.localeCompare(b.sourceId),
    ),
    users: (await db.select().from(users)).sort((a, b) =>
      a.sourceId.localeCompare(b.sourceId),
    ),
    dataLoads: await db.select().from(dataLoads),
  };
}

export async function countRows(db: Database) {
  const snapshot = await snapshotDatabase(db);
  return {
    organizations: snapshot.organizations.length,
    users: snapshot.users.length,
    dataLoads: snapshot.dataLoads.length,
  };
}
