import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import type request from 'supertest';
import type { Database } from '../../src/core/database/database.js';
import { users } from '../../src/db/schema.js';
import { parseDataFiles } from '../../src/platform/data-loading/data-files.js';
import type { DataSet } from '../../src/platform/data-loading/data-files.js';
import { SAMPLE_DATA_DIR } from '../../src/platform/data-loading/load-data.js';

// The sample data as the files say it: expected values come from here, never
// from a generated identifier.
export function readSampleDataSet(): DataSet {
  return parseDataFiles({
    organizationsJson: readFileSync(
      join(SAMPLE_DATA_DIR, 'organizations.json'),
      'utf8',
    ),
    usersJson: readFileSync(join(SAMPLE_DATA_DIR, 'users.json'), 'utf8'),
  });
}

// The identifier the database gave to the user loaded under this source id.
export async function userIdOfSourceId(
  db: Database,
  sourceId: string,
): Promise<string> {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.sourceId, sourceId));
  const row = rows[0];
  if (row === undefined) {
    throw new Error(`no user was loaded under the source id ${sourceId}`);
  }
  return row.id;
}

// The Set-Cookie header lines of a response, whatever their number.
export function setCookieLines(response: request.Response): string[] {
  const header: unknown = response.headers['set-cookie'];
  if (Array.isArray(header)) {
    return header.filter((line): line is string => typeof line === 'string');
  }
  return typeof header === 'string' ? [header] : [];
}

// The Set-Cookie line that sets or clears the named cookie, if any.
export function setCookieLineOf(
  response: request.Response,
  cookieName: string,
): string | undefined {
  return setCookieLines(response).find((line) =>
    line.startsWith(`${cookieName}=`),
  );
}

// The password every loaded user has in the tests (AUTH-R1).
export const DEMO_PASSWORD = 'demo-password';

// The email of the user loaded under this source id, to sign in with.
export async function emailOfSourceId(
  db: Database,
  sourceId: string,
): Promise<string> {
  const rows = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.sourceId, sourceId));
  const row = rows[0];
  if (row === undefined) {
    throw new Error(`no user was loaded under the source id ${sourceId}`);
  }
  return row.email;
}
