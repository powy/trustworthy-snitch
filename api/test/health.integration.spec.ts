import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp } from './helpers/create-test-app.js';
import { createTestResources } from './helpers/test-resources.js';

describe('healthz', () => {
  const resources = createTestResources();
  let app: NestExpressApplication;

  // A database of its own: the application starts a job worker and recovers
  // the runs left behind on the database it is given.
  beforeAll(async () => {
    const database = await resources.migratedDatabase();
    app = await createTestApp([], { databaseUrl: database.url });
  });

  afterAll(async () => {
    await app.close();
    await resources.release();
  });

  it('BASE-R1: GET /api/healthz answers 200 with status ok without a current user', async () => {
    const response = await request(app.getHttpServer()).get('/api/healthz');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });
});
