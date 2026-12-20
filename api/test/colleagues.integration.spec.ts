import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { z } from 'zod';
import { startOpenedMeetingsApp } from './helpers/opened-meetings-app.js';
import { createTestResources } from './helpers/test-resources.js';

// Exact keys: no email, no role.
const colleaguesResponseSchema = z.strictObject({
  users: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      title: z.string().nullable(),
    }),
  ),
});

describe('GET /api/colleagues', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  it("ITEM-R13: the colleagues are the users of the current user's organization, ordered by name, without email", async () => {
    const started = await startOpenedMeetingsApp(resources);
    app = started.app;
    const gammaSourceIds = [
      'user-test-g1',
      'user-test-g2',
      'user-test-g3',
      'user-test-g4',
      'user-test-g5',
    ];
    const deltaSourceIds = ['user-test-d1', 'user-test-d2'];

    // A member of gamma gets the gamma users, and only them.
    const gammaMember = await started.agentOf('user-test-g5');
    const gammaResponse = await gammaMember.get('/api/colleagues');
    expect(gammaResponse.status).toBe(200);
    const gammaUsers = colleaguesResponseSchema.parse(gammaResponse.body).users;
    expect(gammaUsers.map((user) => user.name)).toEqual([
      'Gisèle Testeur',
      'Hugo Testeur',
      'Ismaël Testeur',
      'Jeanne Testeur',
      'Kévin Testeur',
    ]);
    expect(gammaUsers.map((user) => user.id)).toEqual(
      await Promise.all(
        gammaSourceIds.map((sourceId) => started.userIdOf(sourceId)),
      ),
    );
    expect(JSON.stringify(gammaResponse.body)).not.toContain('@');

    // An admin of delta gets the delta users, the current user included.
    const deltaAdmin = await started.agentOf('user-test-d1');
    const deltaResponse = await deltaAdmin.get('/api/colleagues');
    expect(deltaResponse.status).toBe(200);
    const deltaUsers = colleaguesResponseSchema.parse(deltaResponse.body).users;
    expect(deltaUsers.map((user) => user.name)).toEqual([
      'Irène Testeur',
      'Léon Testeur',
    ]);
    expect(deltaUsers.map((user) => user.id).sort()).toEqual(
      (
        await Promise.all(
          deltaSourceIds.map((sourceId) => started.userIdOf(sourceId)),
        )
      ).sort(),
    );

    // No current user: 401, like every route that is not public.
    const withoutUser = await request(started.server).get('/api/colleagues');
    expect(withoutUser.status).toBe(401);
    expect(withoutUser.body.code).toBe('no_current_user');
  });
});
