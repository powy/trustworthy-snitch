import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { ProblemError } from '../src/core/problem-details/problem-details.js';
import { PublicRoute } from '../src/platform/current-user/public-route.decorator.js';
import { createTestApp } from './helpers/create-test-app.js';
import { createTestResources } from './helpers/test-resources.js';

// Test-only controller, marked public so that its requests reach the handler:
// these tests are about the error format, not access. Feature code must not
// copy the mark (BASE-R12: every route needs a current user by default).
@PublicRoute()
@Controller('test-problems')
class ProblemProbeController {
  @Get('unexpected')
  unexpected(): never {
    throw new Error('secret detail zq81');
  }

  @Get('problem')
  problem(): never {
    throw new ProblemError('not_found');
  }
}

describe('problem details', () => {
  const resources = createTestResources();
  let app: NestExpressApplication;

  // A database of its own: the application starts a job worker and recovers
  // the runs left behind on the database it is given.
  beforeAll(async () => {
    const database = await resources.migratedDatabase();
    app = await createTestApp([ProblemProbeController], {
      databaseUrl: database.url,
    });
  });

  afterAll(async () => {
    await app.close();
    await resources.release();
  });

  it('BASE-R13: an unknown route under /api answers 404 not_found as problem details', async () => {
    const response = await request(app.getHttpServer()).get(
      '/api/no-such-route',
    );

    expect(response.status).toBe(404);
    expect(response.headers['content-type']).toMatch(
      /^application\/problem\+json/,
    );
    expect(response.body.status).toBe(404);
    expect(response.body.code).toBe('not_found');
    expect(typeof response.body.type).toBe('string');
    expect(typeof response.body.title).toBe('string');
  });

  it('BASE-R13: an unexpected error answers 500 internal_error without its message', async () => {
    const response = await request(app.getHttpServer()).get(
      '/api/test-problems/unexpected',
    );

    expect(response.status).toBe(500);
    expect(response.headers['content-type']).toMatch(
      /^application\/problem\+json/,
    );
    expect(response.body.code).toBe('internal_error');
    expect(response.text).not.toContain('secret detail zq81');
  });

  it('BASE-R13: a ProblemError thrown by a handler keeps its code and status', async () => {
    const response = await request(app.getHttpServer()).get(
      '/api/test-problems/problem',
    );

    expect(response.status).toBe(404);
    expect(response.headers['content-type']).toMatch(
      /^application\/problem\+json/,
    );
    expect(response.body.code).toBe('not_found');
  });
});
