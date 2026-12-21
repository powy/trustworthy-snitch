import { randomUUID } from 'node:crypto';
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
  readSampleDataSet,
  setCookieLineOf,
  setCookieLines,
  userIdOfSourceId,
} from './helpers/session-fixtures.js';
import { createTestResources } from './helpers/test-resources.js';
import type { TestDatabase } from './helpers/test-database.js';

const COOKIE = 'snitch_user';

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

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  it('BASE-R9: POST /api/session with a known user sets the snitch_user cookie and makes them the current user', async () => {
    const { database, server } = await startLoadedApp();
    const sampleUser = readSampleDataSet().users[0];
    if (sampleUser === undefined) {
      throw new Error('the sample has no user');
    }
    const userId = await userIdOfSourceId(database.db, sampleUser.sourceId);
    const agent = request.agent(server);

    const created = await agent.post('/api/session').send({ userId });

    expect(created.status).toBe(204);
    const cookieLine = setCookieLineOf(created, COOKIE);
    expect(cookieLine).toBeDefined();
    const attributes = (cookieLine ?? '')
      .split(';')
      .map((part) => part.trim().toLowerCase());
    expect(attributes[0]).toBe(`${COOKIE}=${userId}`.toLowerCase());
    expect(attributes).toContain('httponly');
    expect(attributes).toContain('samesite=lax');
    expect(attributes).toContain('path=/');
    expect(attributes).not.toContain('secure');

    const current = await agent.get('/api/session');
    expect(current.status).toBe(200);
    expect(current.body.user.id).toBe(userId);
    expect(current.body.user.name).toBe(sampleUser.name);
  });

  it('BASE-R9: POST /api/session with an unknown user answers 404 user_not_found and changes nothing', async () => {
    const { database, server } = await startLoadedApp();
    const sampleUser = readSampleDataSet().users[0];
    if (sampleUser === undefined) {
      throw new Error('the sample has no user');
    }
    const userId = await userIdOfSourceId(database.db, sampleUser.sourceId);
    const agent = request.agent(server);
    await agent.post('/api/session').send({ userId }).expect(204);

    const refused = await agent
      .post('/api/session')
      .send({ userId: randomUUID() });

    expectProblem(refused, 404, 'user_not_found');
    expect(setCookieLines(refused)).toEqual([]);
    const current = await agent.get('/api/session');
    expect(current.status).toBe(200);
    expect(current.body.user.id).toBe(userId);
  });

  it('BASE-R14: POST /api/session with a body that is not { userId: uuid } answers 400 invalid_request', async () => {
    const { server } = await startLoadedApp();

    for (const body of [{}, { userId: 'abc' }, { userId: 42 }]) {
      const response = await request(server).post('/api/session').send(body);

      expectProblem(response, 400, 'invalid_request');
      expect(setCookieLines(response)).toEqual([]);
    }
  });

  it('BASE-R10: GET /api/session answers the current user and their organization read from the database', async () => {
    const { database, server } = await startLoadedApp();
    const sampleUser = readSampleDataSet().users[0];
    if (sampleUser === undefined) {
      throw new Error('the sample has no user');
    }
    const userId = await userIdOfSourceId(database.db, sampleUser.sourceId);
    const agent = request.agent(server);
    await agent.post('/api/session').send({ userId }).expect(204);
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
    const sampleUser = readSampleDataSet().users[0];
    if (sampleUser === undefined) {
      throw new Error('the sample has no user');
    }
    const removedUserId = await userIdOfSourceId(
      database.db,
      sampleUser.sourceId,
    );
    await resetDatabase(database.db, 'sample', dataDir);

    expectProblem(
      await request(server).get('/api/session'),
      401,
      'no_current_user',
    );
    for (const cookieValue of [randomUUID(), 'not-a-uuid', removedUserId]) {
      const response = await request(server)
        .get('/api/session')
        .set('Cookie', `${COOKIE}=${cookieValue}`);

      expectProblem(response, 401, 'no_current_user');
    }
  });

  it('BASE-R11: DELETE /api/session ends the session', async () => {
    const { database, server } = await startLoadedApp();
    const sampleUser = readSampleDataSet().users[0];
    if (sampleUser === undefined) {
      throw new Error('the sample has no user');
    }
    const userId = await userIdOfSourceId(database.db, sampleUser.sourceId);
    const agent = request.agent(server);
    await agent.post('/api/session').send({ userId }).expect(204);

    const ended = await agent.delete('/api/session');

    expect(ended.status).toBe(204);
    const cookieLine = setCookieLineOf(ended, COOKIE);
    expect(cookieLine).toBeDefined();
    const parts = (cookieLine ?? '').split(';').map((part) => part.trim());
    expect(parts[0]).toBe(`${COOKIE}=`);
    const expires = parts.find((part) =>
      part.toLowerCase().startsWith('expires='),
    );
    expect(expires).toBeDefined();
    expect(
      new Date((expires ?? '').slice('expires='.length)).getTime(),
    ).toBeLessThan(Date.now());
    expectProblem(await agent.get('/api/session'), 401, 'no_current_user');
  });

  it('BASE-R11: DELETE /api/session without a session answers 204', async () => {
    const { server } = await startLoadedApp();

    const response = await request(server).delete('/api/session');

    expect(response.status).toBe(204);
  });
});
