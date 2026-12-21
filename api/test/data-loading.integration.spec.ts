import { readFileSync } from 'node:fs';
import { symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  DataFileError,
  type DataSourceKind,
} from '../src/platform/data-loading/data-files.js';
import { DemoLoadRefusedError } from '../src/platform/data-loading/data-source.js';
import {
  DatabaseAlreadyLoadedError,
  readLoadedSource,
  resetDatabase,
  runDemoLoad,
  SAMPLE_DATA_DIR,
  seedDatabase,
} from '../src/platform/data-loading/load-data.js';
import { dataLoads, organizations, users } from '../src/db/schema.js';
import { countRows, snapshotDatabase } from './helpers/database-snapshot.js';
import {
  inventedDataFiles,
  type DataFileContents,
} from './helpers/temp-data-dir.js';
import { createTestResources } from './helpers/test-resources.js';

const sampleOrganizations = z
  .array(z.object({ id: z.string() }))
  .parse(
    JSON.parse(
      readFileSync(join(SAMPLE_DATA_DIR, 'organizations.json'), 'utf8'),
    ),
  );
const sampleUsers = z
  .array(z.object({ id: z.string(), organization_id: z.string() }))
  .parse(JSON.parse(readFileSync(join(SAMPLE_DATA_DIR, 'users.json'), 'utf8')));

const invalidUsersFiles: DataFileContents = {
  organizations: inventedDataFiles.organizations,
  users: inventedDataFiles.users.map((user, position) =>
    position === 1 ? { ...user, role: 'owner' } : user,
  ),
};

async function loadedSourceOf(
  db: Parameters<typeof readLoadedSource>[0],
): Promise<DataSourceKind | null> {
  return (await readLoadedSource(db))?.source ?? null;
}

describe('data loading', () => {
  const resources = createTestResources();

  afterEach(async () => {
    await resources.release();
  });

  async function missingDataDir(): Promise<string> {
    return join(await resources.dataDir(null), 'missing');
  }

  it('BASE-R3: seed of the sample loads the sample data, even when DATA_DIR holds data files', async () => {
    const { db } = await resources.migratedDatabase();
    const dataDir = await resources.dataDir(inventedDataFiles);

    const summary = await seedDatabase(db, 'sample', dataDir);

    expect(summary).toEqual({
      source: 'sample',
      organizationCount: 2,
      userCount: 6,
    });
    const snapshot = await snapshotDatabase(db);
    expect(snapshot.organizations.map((row) => row.sourceId).sort()).toEqual(
      sampleOrganizations.map((row) => row.id).sort(),
    );
    expect(snapshot.users.map((row) => row.sourceId).sort()).toEqual(
      sampleUsers.map((row) => row.id).sort(),
    );
    const organizationSourceIdById = new Map(
      snapshot.organizations.map((row) => [row.id, row.sourceId]),
    );
    for (const user of snapshot.users) {
      const fileUser = sampleUsers.find((row) => row.id === user.sourceId);
      expect(organizationSourceIdById.get(user.organizationId)).toBe(
        fileUser?.organization_id,
      );
    }
    expect(snapshot.dataLoads).toHaveLength(1);
    expect(snapshot.dataLoads[0]?.source).toBe('sample');
  });

  it('BASE-R3: seed of the data loads the files of DATA_DIR', async () => {
    const { db } = await resources.migratedDatabase();
    const dataDir = await resources.dataDir(inventedDataFiles);

    const summary = await seedDatabase(db, 'data', dataDir);

    expect(summary).toEqual({
      source: 'data',
      organizationCount: 2,
      userCount: 3,
    });
    const snapshot = await snapshotDatabase(db);
    expect(snapshot.organizations.map((row) => row.sourceId)).toEqual([
      'org-test-delta',
      'org-test-gamma',
    ]);
    const delta = snapshot.organizations.find(
      (row) => row.sourceId === 'org-test-delta',
    );
    expect(delta?.name).toBe('Atelier Test Delta');
    expect(delta?.sector).toBeNull();
    expect(snapshot.users.map((row) => row.sourceId)).toEqual([
      'user-test-d1',
      'user-test-g1',
      'user-test-g2',
    ]);
    const gisele = snapshot.users.find(
      (row) => row.sourceId === 'user-test-g1',
    );
    expect(gisele?.email).toBe('gisele.testeur@gamma-test.example');
    expect(gisele?.role).toBe('admin');
    const gamma = snapshot.organizations.find(
      (row) => row.sourceId === 'org-test-gamma',
    );
    expect(gisele?.organizationId).toBe(gamma?.id);
    expect(snapshot.dataLoads).toHaveLength(1);
    expect(snapshot.dataLoads[0]?.source).toBe('data');
  });

  it('BASE-R3: seed of the data names organizations.json and loads nothing when DATA_DIR does not exist', async () => {
    const { db } = await resources.migratedDatabase();

    const failure = await seedDatabase(
      db,
      'data',
      await missingDataDir(),
    ).catch((error: unknown) => error);

    if (!(failure instanceof DataFileError)) {
      throw new Error('seedDatabase did not reject with a DataFileError');
    }
    expect(failure.fileName).toBe('organizations.json');
    expect(failure.fieldPath).toBeNull();
    expect(await countRows(db)).toEqual({
      organizations: 0,
      users: 0,
      dataLoads: 0,
    });
  });

  it('BASE-R3: seed of the data names organizations.json and loads nothing when DATA_DIR exists without it', async () => {
    const { db } = await resources.migratedDatabase();
    const emptyDataDir = await resources.dataDir(null);

    const failure = await seedDatabase(db, 'data', emptyDataDir).catch(
      (error: unknown) => error,
    );

    if (!(failure instanceof DataFileError)) {
      throw new Error('seedDatabase did not reject with a DataFileError');
    }
    expect(failure.fileName).toBe('organizations.json');
    expect(failure.fieldPath).toBeNull();
    expect(await countRows(db)).toEqual({
      organizations: 0,
      users: 0,
      dataLoads: 0,
    });
  });

  it('BASE-R3: seed of the data names users.json and loads nothing when DATA_DIR holds only organizations.json', async () => {
    const { db } = await resources.migratedDatabase();
    const dataDir = await resources.dataDir(null);
    await writeFile(
      join(dataDir, 'organizations.json'),
      JSON.stringify(inventedDataFiles.organizations),
    );

    const failure = await seedDatabase(db, 'data', dataDir).catch(
      (error: unknown) => error,
    );

    if (!(failure instanceof DataFileError)) {
      throw new Error('seedDatabase did not reject with a DataFileError');
    }
    expect(failure.fileName).toBe('users.json');
    expect(await countRows(db)).toEqual({
      organizations: 0,
      users: 0,
      dataLoads: 0,
    });
  });

  it('BASE-R3: seed of the data reports an organizations.json that cannot be read', async () => {
    const { db } = await resources.migratedDatabase();
    const dataDir = await resources.dataDir(null);
    await symlink('organizations.json', join(dataDir, 'organizations.json'));

    const failure = await seedDatabase(db, 'data', dataDir).catch(
      (error: unknown) => error,
    );

    if (!(failure instanceof DataFileError)) {
      throw new Error('seedDatabase did not reject with a DataFileError');
    }
    expect(failure.fileName).toBe('organizations.json');
    expect(await countRows(db)).toEqual({
      organizations: 0,
      users: 0,
      dataLoads: 0,
    });
  });

  it('BASE-R4: seed refuses a database that already holds loaded data and says to use reset', async () => {
    const { db } = await resources.migratedDatabase();
    const dataDir = await missingDataDir();
    await seedDatabase(db, 'sample', dataDir);
    const before = await snapshotDatabase(db);

    const second = seedDatabase(db, 'sample', dataDir);

    await expect(second).rejects.toBeInstanceOf(DatabaseAlreadyLoadedError);
    await expect(second).rejects.toThrow(/reset/);
    expect(await snapshotDatabase(db)).toEqual(before);
  });

  it('BASE-R4: seed refuses a database holding organizations even without a recorded load', async () => {
    const { db } = await resources.migratedDatabase();
    await db
      .insert(organizations)
      .values({ sourceId: 'org-manual', name: 'Entreprise Manuelle Test' });

    await expect(
      seedDatabase(db, 'sample', await missingDataDir()),
    ).rejects.toBeInstanceOf(DatabaseAlreadyLoadedError);

    expect(await countRows(db)).toEqual({
      organizations: 1,
      users: 0,
      dataLoads: 0,
    });
  });

  it('BASE-R5: reset empties every table then loads the named source', async () => {
    const { db } = await resources.migratedDatabase();
    const dataDir = await resources.dataDir(inventedDataFiles);
    await seedDatabase(db, 'data', dataDir);

    const summary = await resetDatabase(db, 'sample', dataDir);

    expect(summary).toEqual({
      source: 'sample',
      organizationCount: 2,
      userCount: 6,
    });
    const snapshot = await snapshotDatabase(db);
    expect(snapshot.organizations.map((row) => row.sourceId).sort()).toEqual(
      sampleOrganizations.map((row) => row.id).sort(),
    );
    expect(snapshot.users.map((row) => row.sourceId).sort()).toEqual(
      sampleUsers.map((row) => row.id).sort(),
    );
    expect(snapshot.dataLoads).toHaveLength(1);
    expect(snapshot.dataLoads[0]?.source).toBe('sample');
  });

  it('BASE-R5: reset loads an empty database', async () => {
    const { db } = await resources.migratedDatabase();

    const summary = await resetDatabase(db, 'sample', await missingDataDir());

    expect(summary.source).toBe('sample');
    expect(await loadedSourceOf(db)).toBe('sample');
    expect(await countRows(db)).toEqual({
      organizations: 2,
      users: 6,
      dataLoads: 1,
    });
  });

  it('BASE-R5: reset of the data leaves the database as it was when DATA_DIR does not exist', async () => {
    const { db } = await resources.migratedDatabase();
    await seedDatabase(db, 'sample', await missingDataDir());
    const before = await snapshotDatabase(db);

    await expect(
      resetDatabase(db, 'data', await missingDataDir()),
    ).rejects.toBeInstanceOf(DataFileError);

    expect(await snapshotDatabase(db)).toEqual(before);
  });

  it('BASE-R6: seed fails before writing anything when a data file does not match its shape', async () => {
    const { db } = await resources.migratedDatabase();
    const dataDir = await resources.dataDir(invalidUsersFiles);

    const failure = await seedDatabase(db, 'data', dataDir).catch(
      (error: unknown) => error,
    );

    if (!(failure instanceof DataFileError)) {
      throw new Error('seedDatabase did not reject with a DataFileError');
    }
    expect(failure.fileName).toBe('users.json');
    expect(failure.fieldPath).toBe('[1].role');
    expect(await countRows(db)).toEqual({
      organizations: 0,
      users: 0,
      dataLoads: 0,
    });
  });

  it('BASE-R6: reset with an invalid data file leaves the database as it was', async () => {
    const { db } = await resources.migratedDatabase();
    await seedDatabase(db, 'sample', await missingDataDir());
    const before = await snapshotDatabase(db);

    await expect(
      resetDatabase(db, 'data', await resources.dataDir(invalidUsersFiles)),
    ).rejects.toBeInstanceOf(DataFileError);

    expect(await snapshotDatabase(db)).toEqual(before);
  });

  it('BASE-Q1: the demo loading seeds an empty database, keeps it when the source is unchanged, resets it when the source changed', async () => {
    const { db } = await resources.migratedDatabase();
    const dataDir = await resources.dataDir(inventedDataFiles);

    expect(await runDemoLoad(db, 'sample', dataDir)).toBe('seed');
    expect(await loadedSourceOf(db)).toBe('sample');
    const afterSeed = await snapshotDatabase(db);

    expect(await runDemoLoad(db, 'sample', dataDir)).toBe('none');
    expect(await snapshotDatabase(db)).toEqual(afterSeed);

    expect(await runDemoLoad(db, 'data', dataDir)).toBe('reset');
    expect(await loadedSourceOf(db)).toBe('data');
    const afterReset = await snapshotDatabase(db);
    expect(afterReset.organizations.map((row) => row.sourceId).sort()).toEqual([
      'org-test-delta',
      'org-test-gamma',
    ]);
    expect(
      await db.select().from(users).where(eq(users.sourceId, 'user-test-d1')),
    ).toHaveLength(1);
    expect(await db.select().from(dataLoads)).toHaveLength(1);
  });

  it('BASE-Q1: the demo loading of the sample refuses a database loaded from DATA_DIR and leaves it as it was', async () => {
    const { db } = await resources.migratedDatabase();
    const dataDir = await resources.dataDir(inventedDataFiles);
    await seedDatabase(db, 'data', dataDir);
    const before = await snapshotDatabase(db);

    const refused = runDemoLoad(db, 'sample', dataDir);

    await expect(refused).rejects.toBeInstanceOf(DemoLoadRefusedError);
    await expect(refused).rejects.toThrow(/reset:sample/);
    expect(await snapshotDatabase(db)).toEqual(before);
  });
});
