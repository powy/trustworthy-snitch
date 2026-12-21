import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { z } from 'zod';
import { ZodValidationPipe } from '../src/core/validation/zod-validation.pipe.js';
import { PublicRoute } from '../src/platform/current-user/public-route.decorator.js';
import { createTestApp } from './helpers/create-test-app.js';
import { createTestResources } from './helpers/test-resources.js';

const bodySchema = z.object({ name: z.string(), count: z.number() });
const querySchema = z.object({ page: z.coerce.number().int().min(1) });
const paramSchema = z.object({ id: z.uuid() });

// Test-only controller, marked public so that its requests reach the pipe and
// the handler: these tests are about validation, not access. Feature code must
// not copy the mark (BASE-R12: every route needs a current user by default).
@PublicRoute()
@Controller('test-validation')
class ValidationProbeController {
  @Post('body')
  body(
    @Body(new ZodValidationPipe(bodySchema)) body: z.infer<typeof bodySchema>,
  ) {
    return body;
  }

  @Get('query')
  query(
    @Query(new ZodValidationPipe(querySchema))
    query: z.infer<typeof querySchema>,
  ) {
    return query;
  }

  @Get('param/:id')
  param(
    @Param(new ZodValidationPipe(paramSchema))
    params: z.infer<typeof paramSchema>,
  ) {
    return params;
  }
}

function expectInvalidRequest(response: request.Response) {
  expect(response.status).toBe(400);
  expect(response.headers['content-type']).toMatch(
    /^application\/problem\+json/,
  );
  expect(response.body.code).toBe('invalid_request');
}

describe('request validation', () => {
  const resources = createTestResources();
  let app: NestExpressApplication;

  // A database of its own: the application starts a job worker and recovers
  // the runs left behind on the database it is given.
  beforeAll(async () => {
    const database = await resources.migratedDatabase();
    app = await createTestApp([ValidationProbeController], {
      databaseUrl: database.url,
    });
  });

  afterAll(async () => {
    await app.close();
    await resources.release();
  });

  it('BASE-R14: a body that does not match its schema answers 400 invalid_request naming the field', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/test-validation/body')
      .send({ name: 'Ada', count: 'wrong-value-kx47' });

    expectInvalidRequest(response);
    const paths = response.body.errors.map(
      (entry: { path: string }) => entry.path,
    );
    expect(paths).toContain('count');
    expect(response.text).not.toContain('wrong-value-kx47');
  });

  it('BASE-R14: a query string that does not match its schema answers 400 invalid_request', async () => {
    const response = await request(app.getHttpServer()).get(
      '/api/test-validation/query?page=zero',
    );

    expectInvalidRequest(response);
  });

  it('BASE-R14: a parameter that does not match its schema answers 400 invalid_request', async () => {
    const response = await request(app.getHttpServer()).get(
      '/api/test-validation/param/not-a-uuid',
    );

    expectInvalidRequest(response);
  });

  it('BASE-R14: a malformed JSON body answers 400 invalid_request', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/test-validation/body')
      .set('Content-Type', 'application/json')
      .send('{"a":');

    expectInvalidRequest(response);
  });

  it('BASE-R13: a JSON body over the size limit answers 400 invalid_request, not 500', async () => {
    const nameOverTheBodyLimit = 'x'.repeat(200_000);

    const response = await request(app.getHttpServer())
      .post('/api/test-validation/body')
      .send({ name: nameOverTheBodyLimit, count: 1 });

    expectInvalidRequest(response);
  });

  it('BASE-R14: a valid request reaches the handler with the parsed values', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/test-validation/body')
      .send({ name: 'Ada', count: 3, ignored: 'extra' });

    expect(response.status).toBeLessThan(300);
    expect(response.body).toEqual({ name: 'Ada', count: 3 });
  });
});
