import { join } from 'node:path';
import { seedDatabase } from '../src/platform/data-loading/load-data.js';
import { startChildApi, type ChildApi } from './helpers/child-api.js';
import { DEMO_PASSWORD, emailOfSourceId } from './helpers/session-fixtures.js';
import { createTestResources } from './helpers/test-resources.js';

const LOGS_TEST_TIMEOUT_MS = 90_000;
const SESSION_COOKIE = 'snitch_session';

describe('the logs of the authentication', () => {
  const resources = createTestResources();
  let childApi: ChildApi | undefined;

  afterEach(async () => {
    await childApi?.stop();
    childApi = undefined;
    await resources.release();
  });

  it(
    'AUTH-R9: no log line and no error message holds a password, a session token or a cookie value',
    async () => {
      const database = await resources.migratedDatabase();
      const dataDir = join(await resources.dataDir(null), 'missing');
      await seedDatabase(database.db, 'sample', dataDir);
      const email = await emailOfSourceId(database.db, 'user-lumiere-1');
      const wrongPassword = 'wrong-pass-4471';
      const refusedPassword = 'refused-pass-9023';
      const started = await startChildApi({
        DATABASE_URL: database.url,
        DATA_DIR: dataDir,
        LOG_LEVEL: 'trace',
      });
      childApi = started;
      const jsonHeaders = { 'content-type': 'application/json' };
      const post = (path: string, body: unknown, cookie?: string) =>
        fetch(`${started.baseUrl}${path}`, {
          method: 'POST',
          headers:
            cookie === undefined ? jsonHeaders : { ...jsonHeaders, cookie },
          body: JSON.stringify(body),
        });

      const signedIn = await post('/api/auth/sign-in', {
        email,
        password: DEMO_PASSWORD,
      });
      expect(signedIn.status).toBe(204);
      const cookieLine = (signedIn.headers.getSetCookie()[0] ?? '').split(
        ';',
      )[0];
      expect(cookieLine?.startsWith(`${SESSION_COOKIE}=`)).toBe(true);
      const cookie = cookieLine ?? '';
      const token = cookie.slice(`${SESSION_COOKIE}=`.length);
      expect(token.length).toBeGreaterThan(0);

      const wrong = await post('/api/auth/sign-in', {
        email,
        password: wrongPassword,
      });
      expect(wrong.status).toBe(401);
      const wrongBody = await wrong.text();
      const invalid = await post('/api/auth/sign-in', {
        email: '',
        password: refusedPassword,
      });
      expect(invalid.status).toBe(400);
      const invalidBody = await invalid.text();
      const guarded = await fetch(`${started.baseUrl}/api/session`, {
        headers: { cookie },
      });
      expect(guarded.status).toBe(200);
      const garbage = await fetch(`${started.baseUrl}/api/session`, {
        headers: { cookie: `${SESSION_COOKIE}=garbage-cookie-value-5521` },
      });
      expect(garbage.status).toBe(401);
      const signedOut = await post('/api/auth/sign-out', {}, cookie);
      expect(signedOut.status).toBe(204);
      const replayed = await fetch(`${started.baseUrl}/api/session`, {
        headers: { cookie },
      });
      expect(replayed.status).toBe(401);
      await started.stop();

      const output = started.output();
      // The requests are logged: the check is not empty.
      expect(output).toContain('/api/auth/sign-in');
      for (const secret of [
        DEMO_PASSWORD,
        wrongPassword,
        refusedPassword,
        token,
        'garbage-cookie-value-5521',
        `${SESSION_COOKIE}=`,
      ]) {
        expect(output, secret).not.toContain(secret);
      }
      for (const body of [wrongBody, invalidBody]) {
        expect(body).not.toContain(wrongPassword);
        expect(body).not.toContain(refusedPassword);
        expect(body).not.toContain(DEMO_PASSWORD);
      }
    },
    LOGS_TEST_TIMEOUT_MS,
  );
});
