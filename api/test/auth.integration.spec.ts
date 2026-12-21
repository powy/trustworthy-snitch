import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { Config } from '../src/core/config/config.js';
import { sessions, users } from '../src/db/schema.js';
import { seedDatabase } from '../src/platform/data-loading/load-data.js';
import { createTestApp } from './helpers/create-test-app.js';
import {
  DEMO_PASSWORD,
  emailOfSourceId,
  setCookieLineOf,
  setCookieLines,
  userIdOfSourceId,
} from './helpers/session-fixtures.js';
import { createTestResources } from './helpers/test-resources.js';

const COOKIE = 'snitch_session';
const SAMPLE_USER = 'user-lumiere-2';
const OTHER_SAMPLE_USER = 'user-moulin-1';
const THIRTY_DAYS_SECONDS = 30 * 24 * 60 * 60;
const THIRTY_DAYS_MS = THIRTY_DAYS_SECONDS * 1000;
const CLOCK_MARGIN_MS = 60_000;
const WEB_ORIGIN = 'http://localhost:5173';
const FOREIGN_ORIGIN = 'http://evil.example';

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

function sha256Of(bytes: Buffer): Buffer {
  return createHash('sha256').update(bytes).digest();
}

// The "name=value" part of a Set-Cookie line.
function cookiePairOf(response: request.Response): string {
  const line = setCookieLineOf(response, COOKIE);
  if (line === undefined) {
    throw new Error('the response sets no session cookie');
  }
  return line.split(';')[0] ?? '';
}

function attributesOf(response: request.Response): string[] {
  return (setCookieLineOf(response, COOKIE) ?? '')
    .split(';')
    .map((part) => part.trim().toLowerCase());
}

describe('authentication routes', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  async function startLoadedApp(configOverrides: Partial<Config> = {}) {
    const database = await resources.migratedDatabase();
    const dataDir = join(await resources.dataDir(null), 'missing');
    await seedDatabase(database.db, 'sample', dataDir);
    app = await createTestApp([], {
      ...configOverrides,
      databaseUrl: database.url,
    });
    const server = app.getHttpServer();

    async function signInBody(userSourceId: string) {
      return {
        email: await emailOfSourceId(database.db, userSourceId),
        password: DEMO_PASSWORD,
      };
    }
    async function signIn(userSourceId: string) {
      return request(server)
        .post('/api/auth/sign-in')
        .send(await signInBody(userSourceId))
        .expect(204);
    }
    return { database, server, signInBody, signIn };
  }

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  it('AUTH-R2: sign-in with a user email and the demo password answers 204 and opens a session', async () => {
    const { database, server, signIn, signInBody } = await startLoadedApp();
    const userId = await userIdOfSourceId(database.db, SAMPLE_USER);

    const response = await signIn(SAMPLE_USER);

    expect(response.status).toBe(204);
    expect(setCookieLineOf(response, COOKIE)).toBeDefined();
    const current = await request(server)
      .get('/api/session')
      .set('Cookie', cookiePairOf(response));
    expect(current.status).toBe(200);
    expect(current.body.user.id).toBe(userId);

    const body = await signInBody(OTHER_SAMPLE_USER);
    const inOtherCase = await request(server)
      .post('/api/auth/sign-in')
      .send({ ...body, email: body.email.toUpperCase() });
    expect(inOtherCase.status).toBe(204);
    const otherCurrent = await request(server)
      .get('/api/session')
      .set('Cookie', cookiePairOf(inOtherCase));
    expect(otherCurrent.body.user.id).toBe(
      await userIdOfSourceId(database.db, OTHER_SAMPLE_USER),
    );
  });

  it('AUTH-R3: an unknown email and a wrong password answer the same 401 invalid_credentials', async () => {
    const { database, server, signInBody } = await startLoadedApp();
    const knownBody = await signInBody(SAMPLE_USER);
    const noHashBody = await signInBody(OTHER_SAMPLE_USER);
    await database.db
      .update(users)
      .set({ passwordHash: null })
      .where(eq(users.sourceId, OTHER_SAMPLE_USER));

    const unknownEmail = await request(server)
      .post('/api/auth/sign-in')
      .send({ email: 'nobody@nowhere.example', password: DEMO_PASSWORD });
    const wrongPassword = await request(server)
      .post('/api/auth/sign-in')
      .send({ ...knownBody, password: 'not-the-password' });
    const noHash = await request(server)
      .post('/api/auth/sign-in')
      .send(noHashBody);

    for (const response of [unknownEmail, wrongPassword, noHash]) {
      expectProblem(response, 401, 'invalid_credentials');
      expect(setCookieLines(response)).toEqual([]);
    }
    expect(wrongPassword.body).toEqual(unknownEmail.body);
    expect(noHash.body).toEqual(unknownEmail.body);
    expect(await database.db.select().from(sessions)).toEqual([]);
  });

  it('AUTH-R4: the cookie is 32 random bytes, only their SHA-256 is stored, with HttpOnly, SameSite=Lax and 30 days', async () => {
    const { database, signIn } = await startLoadedApp();
    const userId = await userIdOfSourceId(database.db, SAMPLE_USER);

    const before = Date.now();
    const first = await signIn(SAMPLE_USER);
    const after = Date.now();
    const second = await signIn(SAMPLE_USER);

    expect(first.status).toBe(204);
    const firstValue = cookiePairOf(first).slice(`${COOKIE}=`.length);
    expect(firstValue).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const tokenBytes = Buffer.from(firstValue, 'base64url');
    expect(tokenBytes).toHaveLength(32);
    expect(cookiePairOf(second)).not.toBe(cookiePairOf(first));

    const rows = await database.db.select().from(sessions);
    expect(rows).toHaveLength(2);
    const row = rows.find((candidate) =>
      candidate.tokenHash.equals(sha256Of(tokenBytes)),
    );
    expect(row?.userId).toBe(userId);
    for (const stored of rows) {
      for (const columnValue of Object.values(stored)) {
        const text =
          columnValue instanceof Buffer
            ? columnValue.toString('hex')
            : String(columnValue);
        expect(text).not.toContain(firstValue);
        expect(text).not.toContain(tokenBytes.toString('hex'));
        expect(text).not.toContain(tokenBytes.toString('base64'));
      }
    }
    const expiresAtMs = row?.expiresAt.getTime() ?? 0;
    expect(expiresAtMs).toBeGreaterThanOrEqual(
      before + THIRTY_DAYS_MS - CLOCK_MARGIN_MS,
    );
    expect(expiresAtMs).toBeLessThanOrEqual(
      after + THIRTY_DAYS_MS + CLOCK_MARGIN_MS,
    );

    const attributes = attributesOf(first);
    expect(attributes).toContain('httponly');
    expect(attributes).toContain('samesite=lax');
    expect(attributes).toContain('path=/');
    expect(attributes).toContain(`max-age=${THIRTY_DAYS_SECONDS}`);
    expect(attributes).not.toContain('secure');
  });

  it('AUTH-R4: the cookie is Secure when WEB_ORIGIN is https', async () => {
    const { signIn } = await startLoadedApp({
      webOrigin: 'https://snitch.example',
    });

    const response = await signIn(SAMPLE_USER);

    expect(response.status).toBe(204);
    expect(attributesOf(response)).toContain('secure');
  });

  it('AUTH-R5: sign-out deletes the session and the same cookie then gets 401', async () => {
    const { database, server, signIn } = await startLoadedApp();
    const signedIn = await signIn(SAMPLE_USER);
    const cookie = cookiePairOf(signedIn);
    expect(await database.db.select().from(sessions)).toHaveLength(1);
    const before = await request(server)
      .get('/api/session')
      .set('Cookie', cookie);
    expect(before.status).toBe(200);

    const signedOut = await request(server)
      .post('/api/auth/sign-out')
      .set('Cookie', cookie);

    expect(signedOut.status).toBe(204);
    const clearing = (setCookieLineOf(signedOut, COOKIE) ?? '')
      .split(';')
      .map((part) => part.trim());
    expect(clearing[0]).toBe(`${COOKIE}=`);
    const expires = clearing.find((part) =>
      part.toLowerCase().startsWith('expires='),
    );
    expect(expires).toBeDefined();
    expect(
      new Date((expires ?? '').slice('expires='.length)).getTime(),
    ).toBeLessThan(Date.now());
    expect(await database.db.select().from(sessions)).toEqual([]);
    expectProblem(
      await request(server).get('/api/session').set('Cookie', cookie),
      401,
      'no_current_user',
    );

    const withoutCookie = await request(server).post('/api/auth/sign-out');
    expect(withoutCookie.status).toBe(204);
    const again = await request(server)
      .post('/api/auth/sign-out')
      .set('Cookie', cookie);
    expect(again.status).toBe(204);
  });

  it('AUTH-R6: an expired session gets 401 no_current_user, a malformed cookie too', async () => {
    const { database, server } = await startLoadedApp();
    const userId = await userIdOfSourceId(database.db, SAMPLE_USER);
    async function cookieOfSessionExpiringAt(expiresAt: Date): Promise<string> {
      const token = randomBytes(32);
      await database.db.insert(sessions).values({
        userId,
        tokenHash: sha256Of(token),
        expiresAt,
      });
      return `${COOKIE}=${token.toString('base64url')}`;
    }
    const expired = await cookieOfSessionExpiringAt(
      new Date(Date.now() - 1000),
    );
    const valid = await cookieOfSessionExpiringAt(
      new Date(Date.now() + 60 * 60 * 1000),
    );

    expect(
      (await request(server).get('/api/session').set('Cookie', valid)).status,
    ).toBe(200);
    expectProblem(
      await request(server).get('/api/session').set('Cookie', expired),
      401,
      'no_current_user',
    );
    for (const malformed of [
      `${COOKIE}=`,
      `${COOKIE}=abc`,
      `${COOKIE}=${'A'.repeat(44)}`,
    ]) {
      expectProblem(
        await request(server).get('/api/session').set('Cookie', malformed),
        401,
        'no_current_user',
      );
    }
  });

  it('AUTH-R7: an unsafe request from another origin gets 403 invalid_origin', async () => {
    const { database, server, signInBody } = await startLoadedApp();
    const body = await signInBody(SAMPLE_USER);

    const refusedSignIn = await request(server)
      .post('/api/auth/sign-in')
      .set('Origin', FOREIGN_ORIGIN)
      .send(body);
    expectProblem(refusedSignIn, 403, 'invalid_origin');
    expect(setCookieLines(refusedSignIn)).toEqual([]);
    expect(await database.db.select().from(sessions)).toEqual([]);

    const fromOwnOrigin = await request(server)
      .post('/api/auth/sign-in')
      .set('Origin', WEB_ORIGIN)
      .send(body);
    expect(fromOwnOrigin.status).toBe(204);
    const withoutOrigin = await request(server)
      .post('/api/auth/sign-in')
      .send(body);
    expect(withoutOrigin.status).toBe(204);

    const cookie = cookiePairOf(fromOwnOrigin);
    expect(await database.db.select().from(sessions)).toHaveLength(2);
    expectProblem(
      await request(server)
        .post('/api/auth/sign-out')
        .set('Origin', FOREIGN_ORIGIN)
        .set('Cookie', cookie),
      403,
      'invalid_origin',
    );
    expect(await database.db.select().from(sessions)).toHaveLength(2);
    expect(
      (await request(server).get('/api/session').set('Cookie', cookie)).status,
    ).toBe(200);

    const readFromElsewhere = await request(server)
      .get('/api/session')
      .set('Origin', FOREIGN_ORIGIN)
      .set('Cookie', cookie);
    expect(readFromElsewhere.status).toBe(200);

    // The case the guard exists for: a write to a data route, sent from
    // another origin with a valid session. And without a session the origin
    // is still refused first: 403, not 401.
    const dataWritePath = `/api/meetings/${randomUUID()}/items`;
    expectProblem(
      await request(server)
        .post(dataWritePath)
        .set('Origin', FOREIGN_ORIGIN)
        .set('Cookie', cookie)
        .send({}),
      403,
      'invalid_origin',
    );
    expectProblem(
      await request(server)
        .post(dataWritePath)
        .set('Origin', FOREIGN_ORIGIN)
        .send({}),
      403,
      'invalid_origin',
    );

    await request(server)
      .post('/api/auth/sign-out')
      .set('Origin', WEB_ORIGIN)
      .set('Cookie', cookie)
      .expect(204);
    expect(await database.db.select().from(sessions)).toHaveLength(1);
  });

  it('AUTH-R8: the selector routes answer 404 and GET /api/session still answers the current user', async () => {
    const { database, server, signIn } = await startLoadedApp();
    const userId = await userIdOfSourceId(database.db, SAMPLE_USER);
    const cookie = cookiePairOf(await signIn(SAMPLE_USER));

    for (const withSession of [false, true]) {
      const send = (method: 'get' | 'post' | 'delete', path: string) => {
        const pending = request(server)[method](path);
        return withSession ? pending.set('Cookie', cookie) : pending;
      };
      const label = withSession ? 'with a session' : 'without a session';

      expect(
        (await send('post', '/api/session').send({ userId })).status,
        `POST /api/session ${label}`,
      ).toBe(404);
      expect(
        (await send('delete', '/api/session')).status,
        `DELETE /api/session ${label}`,
      ).toBe(404);
      expect(
        (await send('get', '/api/users')).status,
        `GET /api/users ${label}`,
      ).toBe(404);
    }

    const current = await request(server)
      .get('/api/session')
      .set('Cookie', cookie);
    expect(current.status).toBe(200);
    expect(current.body.user.id).toBe(userId);
  });
});
