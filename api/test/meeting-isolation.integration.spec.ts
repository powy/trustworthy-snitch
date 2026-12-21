import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createOpenApiDocument } from '../src/core/openapi/openapi.js';
import { snapshotMeetingTables } from './helpers/meeting-data.js';
import { startOpenedMeetingsApp } from './helpers/opened-meetings-app.js';
import { createTestResources } from './helpers/test-resources.js';

type MeetingRoute = Readonly<{
  method: 'get' | 'post' | 'put' | 'patch' | 'delete';
  path: string;
}>;

// MEET-R11, AGENTS.md rule 5: every route that carries :meetingId. A new route
// carrying :meetingId is added to this list; the test below fails when a
// documented route with a path parameter, whatever its name, is missing from
// it.
export const MEETING_ROUTES: readonly MeetingRoute[] = [
  { method: 'get', path: '/api/meetings/:meetingId' },
  { method: 'get', path: '/api/meetings/:meetingId/transcript' },
];

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

function concretePathOf(route: MeetingRoute, meetingId: string): string {
  return route.path.replace(':meetingId', meetingId);
}

function documentedLabel(route: MeetingRoute): string {
  return `${route.method.toUpperCase()} ${route.path.replace(':meetingId', '{meetingId}')}`;
}

describe('the isolation of meeting routes', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  async function start() {
    const started = await startOpenedMeetingsApp(resources);
    app = started.app;
    return started;
  }

  // Every route of the list, for one user and one meeting: the answer must be
  // the 404 of an unknown meeting, body included.
  async function expectNotFoundOnEveryRoute(
    started: Awaited<ReturnType<typeof start>>,
    userSourceId: string,
    meetingSourceId: string,
  ) {
    const agent = await started.agentOf(userSourceId);
    const meetingId = started.meetingIdOf(meetingSourceId);
    for (const route of MEETING_ROUTES) {
      const unknown = await agent[route.method](
        concretePathOf(route, randomUUID()),
      );
      expect(unknown.status, documentedLabel(route)).toBe(404);

      const refused = await agent[route.method](
        concretePathOf(route, meetingId),
      );

      const label = `${userSourceId} ${documentedLabel(route)} ${meetingSourceId}`;
      expect(refused.status, label).toBe(404);
      expect(refused.body, label).toEqual(unknown.body);
      expect(refused.body.code, label).toBe('not_found');
    }
  }

  async function listedSourceIds(
    started: Awaited<ReturnType<typeof start>>,
    userSourceId: string,
  ): Promise<string[]> {
    const agent = await started.agentOf(userSourceId);
    const response = await agent.get('/api/meetings');
    expect(response.status).toBe(200);
    const listedIds: string[] = response.body.meetings.map(
      (meeting: { id: string }) => meeting.id,
    );
    return [
      'meeting-test-open',
      'meeting-test-private',
      'meeting-test-delta',
    ].filter((sourceId) => listedIds.includes(started.meetingIdOf(sourceId)));
  }

  it('MEET-R9: an admin who is neither participant nor recipient gets 404 on every meeting route, and the meeting is absent from their list', async () => {
    const started = await start();

    await expectNotFoundOnEveryRoute(
      started,
      'user-test-g1',
      'meeting-test-private',
    );

    expect(await listedSourceIds(started, 'user-test-g1')).not.toContain(
      'meeting-test-private',
    );
  });

  it('MEET-R10: a member who is neither participant nor recipient gets 404 on every meeting route', async () => {
    const started = await start();

    await expectNotFoundOnEveryRoute(
      started,
      'user-test-g5',
      'meeting-test-private',
    );
    await expectNotFoundOnEveryRoute(
      started,
      'user-test-g5',
      'meeting-test-open',
    );

    expect(await listedSourceIds(started, 'user-test-g5')).toEqual([]);
  });

  it('MEET-R11: every route carrying :meetingId answers 404 to a user without access and 401 without a current user', async () => {
    const started = await start();
    const withoutAccess = [
      ['user-test-g1', 'meeting-test-private'],
      ['user-test-g5', 'meeting-test-private'],
      ['user-test-d1', 'meeting-test-open'],
      ['user-test-d2', 'meeting-test-private'],
    ] as const;

    for (const [userSourceId, meetingSourceId] of withoutAccess) {
      await expectNotFoundOnEveryRoute(started, userSourceId, meetingSourceId);
    }

    const owner = await started.agentOf('user-test-g2');
    for (const route of MEETING_ROUTES) {
      const withoutCookie = await request(started.server)[route.method](
        concretePathOf(route, started.meetingIdOf('meeting-test-open')),
      );
      expect(withoutCookie.status, documentedLabel(route)).toBe(401);
      expect(withoutCookie.body.code, documentedLabel(route)).toBe(
        'no_current_user',
      );

      // The list is reachable: with access, the same route does not answer 404.
      const withAccess = await owner[route.method](
        concretePathOf(route, started.meetingIdOf('meeting-test-open')),
      );
      expect(withAccess.status, documentedLabel(route)).toBe(200);
    }
  });

  it('MEET-R11: the list covers every documented route that carries a meeting identifier', async () => {
    const started = await start();
    const document = createOpenApiDocument(started.app);
    const documented = Object.entries(document.paths)
      .filter(([path]) => path.includes('{'))
      .flatMap(([path, item]) =>
        HTTP_METHODS.filter((method) => item[method] !== undefined).map(
          (method) => `${method.toUpperCase()} ${path}`,
        ),
      );

    expect(documented.sort()).toEqual(
      MEETING_ROUTES.map(documentedLabel).sort(),
    );
  });

  it('MEET-R14: no route creates, changes or deletes a transcript turn', async () => {
    const started = await start();
    const document = createOpenApiDocument(started.app);
    const operations = Object.entries(document.paths).flatMap(([path, item]) =>
      HTTP_METHODS.filter((method) => item[method] !== undefined).map(
        (method) => ({ method, path }),
      ),
    );
    const openId = started.meetingIdOf('meeting-test-open');
    const turnsBefore = (await snapshotMeetingTables(started.database.db))
      .turns;
    expect(turnsBefore.length).toBeGreaterThan(0);

    expect(
      operations.filter(
        (operation) =>
          operation.method !== 'get' && operation.path.includes('transcript'),
      ),
    ).toEqual([]);

    for (const operation of operations.filter(
      ({ method }) => method !== 'get',
    )) {
      // A fresh agent each time: DELETE /api/session clears its cookie.
      const agent = await started.agentOf('user-test-g2');
      const concretePath = operation.path
        .replace('{meetingId}', openId)
        .replace(/\{[^}]+\}/g, () => randomUUID());

      await agent[operation.method](concretePath);
    }

    const owner = await started.agentOf('user-test-g2');
    for (const method of ['post', 'put', 'patch', 'delete'] as const) {
      const response = await owner[method](
        `/api/meetings/${openId}/transcript`,
      );
      expect(response.status, method).toBe(404);
    }
    expect((await snapshotMeetingTables(started.database.db)).turns).toEqual(
      turnsBefore,
    );
  });
});
