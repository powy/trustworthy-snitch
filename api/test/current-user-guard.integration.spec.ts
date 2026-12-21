import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { Body, Controller, Get, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { createOpenApiDocument } from '../src/core/openapi/openapi.js';
import { users } from '../src/db/schema.js';
import { CurrentUserParam } from '../src/platform/current-user/current-user.decorator.js';
import type { CurrentUser } from '../src/platform/current-user/current-user.js';
import { seedDatabase } from '../src/platform/data-loading/load-data.js';
import { createTestApp } from './helpers/create-test-app.js';
import {
  readSampleDataSet,
  userIdOfSourceId,
} from './helpers/session-fixtures.js';
import { createTestResources } from './helpers/test-resources.js';

// A route added under /api by a feature: it carries no PublicRoute mark.
@Controller('test-current-user')
class GuardedProbeController {
  @Get()
  read(@CurrentUserParam() user: CurrentUser) {
    return { userId: user.id, organizationId: user.organization.id };
  }

  @Post()
  write(@CurrentUserParam() user: CurrentUser, @Body() _body: unknown) {
    return { userId: user.id, organizationId: user.organization.id };
  }
}

const PUBLIC_OPERATIONS = [
  'GET /api/healthz',
  'GET /api/meta',
  'GET /api/users',
  'POST /api/session',
  'DELETE /api/session',
];

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

describe('the current-user guard', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  async function startLoadedApp(
    testControllers: Parameters<typeof createTestApp>[0] = [],
  ) {
    const database = await resources.migratedDatabase();
    const dataDir = join(await resources.dataDir(null), 'missing');
    await seedDatabase(database.db, 'sample', dataDir);
    app = await createTestApp(testControllers, { databaseUrl: database.url });
    return { database, server: app.getHttpServer() };
  }

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  it('BASE-R12: every documented route other than healthz, meta, users and session answers 401 without a current user', async () => {
    const { server } = await startLoadedApp();
    if (app === undefined) {
      throw new Error('the application did not start');
    }
    const document = createOpenApiDocument(app);
    const operations = Object.entries(document.paths).flatMap(([path, item]) =>
      HTTP_METHODS.filter((method) => item[method] !== undefined).map(
        (method) => ({ method, path }),
      ),
    );
    const label = (operation: { method: string; path: string }) =>
      `${operation.method.toUpperCase()} ${operation.path}`;

    expect(
      operations
        .map(label)
        .filter((entry) => PUBLIC_OPERATIONS.includes(entry))
        .sort(),
    ).toEqual([...PUBLIC_OPERATIONS].sort());

    for (const operation of operations) {
      const concretePath = operation.path.replace(/\{[^}]+\}/g, () =>
        randomUUID(),
      );
      const response = await request(server)[operation.method](concretePath);

      if (PUBLIC_OPERATIONS.includes(label(operation))) {
        expect(response.status, label(operation)).not.toBe(401);
      } else {
        expect(response.status, label(operation)).toBe(401);
        expect(response.body.code, label(operation)).toBe('no_current_user');
      }
    }
  });

  it('BASE-R12: a route added under /api needs a current user by default and gets it from the guard only', async () => {
    const { database, server } = await startLoadedApp([GuardedProbeController]);
    const sampleUser = readSampleDataSet().users[0];
    if (sampleUser === undefined) {
      throw new Error('the sample has no user');
    }
    const userId = await userIdOfSourceId(database.db, sampleUser.sourceId);
    const [row] = await database.db
      .select({ organizationId: users.organizationId })
      .from(users)
      .where(eq(users.id, userId));
    if (row === undefined) {
      throw new Error('the user row disappeared');
    }

    const withoutCookie = await request(server).get('/api/test-current-user');
    expect(withoutCookie.status).toBe(401);
    expect(withoutCookie.body.code).toBe('no_current_user');

    const inHeaderAndQuery = await request(server)
      .get('/api/test-current-user')
      .query({ userId })
      .set('x-user-id', userId);
    expect(inHeaderAndQuery.status).toBe(401);

    const inBody = await request(server)
      .post('/api/test-current-user')
      .send({ userId });
    expect(inBody.status).toBe(401);

    const withCookie = await request(server)
      .get('/api/test-current-user')
      .set('Cookie', `snitch_user=${userId}`);
    expect(withCookie.status).toBe(200);
    expect(withCookie.body).toEqual({
      userId,
      organizationId: row.organizationId,
    });
  });
});
