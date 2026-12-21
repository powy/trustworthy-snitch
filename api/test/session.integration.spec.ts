import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { organizations, users } from '../src/db/schema.js';
import {
  resetDatabase,
  seedDatabase,
} from '../src/platform/data-loading/load-data.js';
import { createTestApp } from './helpers/create-test-app.js';
import {
  DEMO_PASSWORD,
  emailOfSourceId,
  readSampleDataSet,
  userIdOfSourceId,
} from './helpers/session-fixtures.js';
import { createTestResources } from './helpers/test-resources.js';
import type { TestDatabase } from './helpers/test-database.js';

const COOKIE = 'snitch_session';

function expectProblem(
  response: request.Response,
  status: number,
  code: string,
) {
  expect(response.status).toBe(status);
  expect(response.headers['content-type']).toMatch(
    /^application\/problem\+json/,
  );
  expect(response.body.code).toBe(code);
}

describe('session routes', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  async function startLoadedApp(): Promise<{
    database: TestDatabase;
    dataDir: string;
    server: ReturnType<NestExpressApplication['getHttpServer']>;
  }> {
    const database = await resources.migratedDatabase();
    const dataDir = join(await resources.dataDir(null), 'missing');
    await seedDatabase(database.db, 'sample', dataDir);
    app = await createTestApp([], { databaseUrl: database.url });
    return { database, dataDir, server: app.getHttpServer() };
  }

  function firstSampleUser() {
    const sampleUser = readSampleDataSet().users[0];
    if (sampleUser === undefined) {
      throw new Error('the sample has no user');
    }
    return sampleUser;
  }

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  it('BASE-R10: GET /api/session answers the current user and their organization read from the database', async () => {
    const { database, server } = await startLoadedApp();
    const sampleUser = firstSampleUser();
    const userId = await userIdOfSourceId(database.db, sampleUser.sourceId);
    const agent = request.agent(server);
    await agent
      .post('/api/auth/sign-in')
      .send({
        email: await emailOfSourceId(database.db, sampleUser.sourceId),
        password: DEMO_PASSWORD,
      })
      .expect(204);
    const [userRow] = await database.db
      .update(users)
      .set({ name: 'Renamed Test User' })
      .where(eq(users.id, userId))
      .returning({ organizationId: users.organizationId });
    if (userRow === undefined) {
      throw new Error('the user row disappeared');
    }
    await database.db
      .update(organizations)
      .set({ name: 'Renamed Test Organization' })
      .where(eq(organizations.id, userRow.organizationId));

    const response = await agent.get('/api/session');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      user: {
        id: userId,
        name: 'Renamed Test User',
        title: sampleUser.title,
        role: sampleUser.role,
        organization: {
          id: userRow.organizationId,
          name: 'Renamed Test Organization',
          language: 'fr',
        },
      },
    });
  });

  it('BASE-R10: GET /api/session answers 401 no_current_user without a valid cookie', async () => {
    const { database, dataDir, server } = await startLoadedApp();
    const sampleUser = firstSampleUser();
    const agent = request.agent(server);
    await agent
      .post('/api/auth/sign-in')
      .send({
        email: await emailOfSourceId(database.db, sampleUser.sourceId),
        password: DEMO_PASSWORD,
      })
      .expect(204);
    expect((await agent.get('/api/session')).status).toBe(200);
    // The reload erases the sessions: the agent's cookie now names no one.
    await resetDatabase(database.db, 'sample', dataDir);

    expectProblem(
      await request(server).get('/api/session'),
      401,
      'no_current_user',
    );
    expectProblem(await agent.get('/api/session'), 401, 'no_current_user');
    const unknownToken = randomBytes(32).toString('base64url');
    for (const cookieValue of [unknownToken, 'not-a-token']) {
      const response = await request(server)
        .get('/api/session')
        .set('Cookie', `${COOKIE}=${cookieValue}`);

      expectProblem(response, 401, 'no_current_user');
    }
  });
});
