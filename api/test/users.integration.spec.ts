import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { z } from 'zod';
import { seedDatabase } from '../src/platform/data-loading/load-data.js';
import { createTestApp } from './helpers/create-test-app.js';
import { readSampleDataSet } from './helpers/session-fixtures.js';
import { createTestResources } from './helpers/test-resources.js';

const usersResponseSchema = z.object({
  users: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      title: z.string().nullable(),
      role: z.enum(['admin', 'member']),
      organizationName: z.string(),
    }),
  ),
});

describe('GET /api/users', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  it('BASE-R8: GET /api/users lists every user with name, title, role and organization name, without a current user', async () => {
    const database = await resources.migratedDatabase();
    const missingDataDir = join(await resources.dataDir(null), 'missing');
    await seedDatabase(database.db, 'sample', missingDataDir);
    app = await createTestApp([], { databaseUrl: database.url });

    const response = await request(app.getHttpServer()).get('/api/users');

    expect(response.status).toBe(200);
    const sample = readSampleDataSet();
    expect(response.body.users).toHaveLength(sample.users.length);
    for (const entry of response.body.users) {
      expect(Object.keys(entry).sort()).toEqual([
        'id',
        'name',
        'organizationName',
        'role',
        'title',
      ]);
    }
    const { users } = usersResponseSchema.parse(response.body);
    const expected = sample.users.map((user) => ({
      name: user.name,
      title: user.title,
      role: user.role,
      organizationName:
        sample.organizations.find(
          (organization) => organization.sourceId === user.organizationSourceId,
        )?.name ?? null,
    }));
    const received = users.map(({ id: _id, ...rest }) => rest);
    expect(received).toHaveLength(expected.length);
    expect(received).toEqual(expect.arrayContaining(expected));

    // Ordered by organization name: each organization's users are together,
    // organizations in ascending order of name.
    const organizationNames = users.map((user) => user.organizationName);
    const distinctInOrder = organizationNames.filter(
      (name, index) => organizationNames.indexOf(name) === index,
    );
    expect(distinctInOrder).toEqual(
      sample.organizations.map((organization) => organization.name).sort(),
    );
    expect(organizationNames).toEqual(
      [...organizationNames].sort((first, second) =>
        first < second ? -1 : first > second ? 1 : 0,
      ),
    );

    // Then by user name. Only where every name starts with an unaccented
    // capital: the order of accented letters depends on the database collation.
    for (const organizationName of distinctInOrder) {
      const names = users
        .filter((user) => user.organizationName === organizationName)
        .map((user) => user.name);
      if (names.every((name) => /^[A-Z]/.test(name))) {
        expect(names).toEqual([...names].sort());
      }
    }
  });

  it('BASE-R8: GET /api/users answers an empty list on an empty database', async () => {
    const database = await resources.migratedDatabase();
    app = await createTestApp([], { databaseUrl: database.url });

    const response = await request(app.getHttpServer()).get('/api/users');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ users: [] });
  });
});
