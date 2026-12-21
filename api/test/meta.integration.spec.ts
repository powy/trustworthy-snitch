import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { z } from 'zod';
import {
  resetDatabase,
  seedDatabase,
} from '../src/platform/data-loading/load-data.js';
import { createTestApp } from './helpers/create-test-app.js';
import { readSampleDataSet } from './helpers/session-fixtures.js';
import { inventedDataFiles } from './helpers/temp-data-dir.js';
import { createTestResources } from './helpers/test-resources.js';

describe('GET /api/meta', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  async function startAppOn(
    databaseUrl: string,
  ): Promise<NestExpressApplication> {
    app = await createTestApp([], { databaseUrl });
    return app;
  }

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  it('BASE-R7: GET /api/meta answers null when nothing was loaded', async () => {
    const database = await resources.migratedDatabase();
    const server = (await startAppOn(database.url)).getHttpServer();

    const response = await request(server).get('/api/meta');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      dataSource: null,
      loadedAt: null,
      sampleUsers: [],
    });
  });

  it('BASE-R7: GET /api/meta answers the loaded source and when', async () => {
    const database = await resources.migratedDatabase();
    const missingDataDir = join(await resources.dataDir(null), 'missing');
    const server = (await startAppOn(database.url)).getHttpServer();

    const before = new Date();
    await seedDatabase(database.db, 'sample', missingDataDir);
    const after = new Date();
    const response = await request(server).get('/api/meta');

    expect(response.status).toBe(200);
    expect(response.body.dataSource).toBe('sample');
    expect(typeof response.body.loadedAt).toBe('string');
    const loadedAtText = z.string().parse(response.body.loadedAt);
    const loadedAt = new Date(loadedAtText);
    expect(loadedAt.toISOString()).toBe(loadedAtText);
    expect(loadedAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(loadedAt.getTime()).toBeLessThanOrEqual(after.getTime());
  });

  it('AUTH-R11: GET /api/meta lists the sample users only when the sample is loaded', async () => {
    const sampleDataSet = readSampleDataSet();
    const sampleUser = (sourceId: string) => {
      const user = sampleDataSet.users.find(
        (candidate) => candidate.sourceId === sourceId,
      );
      const organization = sampleDataSet.organizations.find(
        (candidate) => candidate.sourceId === user?.organizationSourceId,
      );
      if (user === undefined || organization === undefined) {
        throw new Error(`the sample has no user ${sourceId}`);
      }
      return {
        name: user.name,
        email: user.email,
        organizationName: organization.name,
      };
    };
    // By organization name, then by user name, in French alphabetical order.
    const expectedSampleUsers = [
      'user-lumiere-2',
      'user-lumiere-1',
      'user-lumiere-3',
      'user-moulin-1',
      'user-moulin-2',
      'user-moulin-3',
    ].map(sampleUser);
    expect(expectedSampleUsers).toHaveLength(sampleDataSet.users.length);
    const sampleDatabase = await resources.migratedDatabase();
    const missingDataDir = join(await resources.dataDir(null), 'missing');
    await seedDatabase(sampleDatabase.db, 'sample', missingDataDir);
    const sampleServer = (await startAppOn(sampleDatabase.url)).getHttpServer();

    const sampleResponse = await request(sampleServer).get('/api/meta');

    expect(sampleResponse.status).toBe(200);
    expect(sampleResponse.body.dataSource).toBe('sample');
    expect(sampleResponse.body.sampleUsers).toEqual(expectedSampleUsers);

    await app?.close();
    const dataDatabase = await resources.migratedDatabase();
    const dataDir = await resources.dataDir(inventedDataFiles);
    await resetDatabase(dataDatabase.db, 'data', dataDir);
    const dataServer = (await startAppOn(dataDatabase.url)).getHttpServer();

    const dataResponse = await request(dataServer).get('/api/meta');

    expect(dataResponse.body.dataSource).toBe('data');
    expect(dataResponse.body.sampleUsers).toEqual([]);
  });

  it('BASE-R7: GET /api/meta answers data after a load of DATA_DIR', async () => {
    const database = await resources.migratedDatabase();
    const dataDir = await resources.dataDir(inventedDataFiles);
    await resetDatabase(database.db, 'data', dataDir);
    const server = (await startAppOn(database.url)).getHttpServer();

    const response = await request(server).get('/api/meta');

    expect(response.status).toBe(200);
    expect(response.body.dataSource).toBe('data');
  });
});
