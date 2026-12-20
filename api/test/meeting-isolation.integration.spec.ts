import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createOpenApiDocument } from '../src/core/openapi/openapi.js';
import { extractionRuns, itemShares, items } from '../src/db/schema.js';
import { snapshotMeetingTables } from './helpers/meeting-data.js';
import { insertOneItemPerMeeting } from './helpers/items-fixtures.js';
import { startOpenedMeetingsApp } from './helpers/opened-meetings-app.js';
import { createTestResources } from './helpers/test-resources.js';

type MeetingRoute = Readonly<{
  method: 'get' | 'post' | 'put' | 'patch' | 'delete';
  path: string;
  // Sent as the JSON body when present.
  body?: Readonly<Record<string, unknown>>;
  // The JSON body when it holds the identifier of a user, known at run time.
  bodyOf?: (ids: RouteIds) => Readonly<Record<string, unknown>>;
  // What a user with access who is not the owner gets (a participant).
  reachableStatus: number;
}>;

// The identifiers a body may need: the colleague an item is shared with (g5).
type RouteIds = Readonly<{ itemRecipientId: string }>;

// MEET-R11, AGENTS.md rule 5: every route that carries :meetingId. A new route
// carrying :meetingId is added to this list; the test below fails when a
// documented route is missing from it.
export const MEETING_ROUTES: readonly MeetingRoute[] = [
  { method: 'get', path: '/api/meetings/:meetingId', reachableStatus: 200 },
  {
    method: 'get',
    path: '/api/meetings/:meetingId/transcript',
    reachableStatus: 200,
  },
  {
    method: 'delete',
    path: '/api/meetings/:meetingId/shares/:userId',
    reachableStatus: 403,
  },
  {
    method: 'post',
    path: '/api/meetings/:meetingId/extractions',
    reachableStatus: 202,
  },
  {
    method: 'get',
    path: '/api/meetings/:meetingId/extractions/latest',
    reachableStatus: 200,
  },
  {
    method: 'get',
    path: '/api/meetings/:meetingId/items',
    reachableStatus: 200,
  },
  {
    method: 'patch',
    path: '/api/items/:itemId',
    body: { reviewState: 'validated' },
    reachableStatus: 200,
  },
  {
    method: 'post',
    path: '/api/items/:itemId/shares',
    bodyOf: ({ itemRecipientId }) => ({ userId: itemRecipientId }),
    reachableStatus: 204,
  },
  {
    method: 'get',
    path: '/api/items/:itemId/shares',
    reachableStatus: 200,
  },
  {
    method: 'post',
    path: '/api/meetings/:meetingId/items',
    body: {
      type: 'decision',
      text: 'Décision ajoutée pour le test',
      owner: { name: 'Gaëtan Invité' },
    },
    reachableStatus: 201,
  },
];

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

// :userId is a real share recipient of the meeting where it has one, :itemId
// an item of the meeting under test.
function concretePathOf(
  route: MeetingRoute,
  meetingId: string,
  userId: string,
  itemId: string,
): string {
  return route.path
    .replace(':meetingId', meetingId)
    .replace(':userId', userId)
    .replace(':itemId', itemId);
}

type RouteCaller = Record<
  MeetingRoute['method'],
  (path: string) => request.Test
>;

// Sends the route's body when it has one.
function callRoute(
  caller: RouteCaller,
  route: MeetingRoute,
  path: string,
  ids: RouteIds,
): request.Test {
  const pending = caller[route.method](path);
  const body = route.bodyOf === undefined ? route.body : route.bodyOf(ids);
  return body === undefined ? pending : pending.send(body);
}

function documentedLabel(route: MeetingRoute): string {
  return `${route.method.toUpperCase()} ${route.path.replace(/:(\w+)/g, '{$1}')}`;
}

describe('the isolation of meeting routes', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  // One item is inserted for each meeting: :itemId is the one of the meeting
  // under test.
  async function start() {
    const started = await startOpenedMeetingsApp(resources);
    app = started.app;
    const itemIdByMeetingId = await insertOneItemPerMeeting(
      started.database.db,
    );
    const itemIdOf = (meetingId: string): string => {
      const itemId = itemIdByMeetingId.get(meetingId);
      if (itemId === undefined) {
        throw new Error('no item was inserted for this meeting');
      }
      return itemId;
    };
    return { ...started, itemIdOf };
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
    const userId = await shareRecipientIdOf(started, meetingSourceId);
    const ids = { itemRecipientId: await started.userIdOf('user-test-g5') };
    const sharesBefore = (await snapshotMeetingTables(started.database.db))
      .shares;
    const itemsBefore = await started.database.db.select().from(items);
    for (const route of MEETING_ROUTES) {
      const unknown = await callRoute(
        agent,
        route,
        concretePathOf(route, randomUUID(), userId, randomUUID()),
        ids,
      );
      expect(unknown.status, documentedLabel(route)).toBe(404);

      const refused = await callRoute(
        agent,
        route,
        concretePathOf(route, meetingId, userId, started.itemIdOf(meetingId)),
        ids,
      );

      const label = `${userSourceId} ${documentedLabel(route)} ${meetingSourceId}`;
      expect(refused.status, label).toBe(404);
      expect(refused.body, label).toEqual(unknown.body);
      expect(refused.body.code, label).toBe('not_found');
    }
    expect(
      (await snapshotMeetingTables(started.database.db)).shares,
      `${userSourceId} ${meetingSourceId}: shares unchanged`,
    ).toEqual(sharesBefore);
    expect(
      await started.database.db.select().from(items),
      `${userSourceId} ${meetingSourceId}: items unchanged`,
    ).toEqual(itemsBefore);
    expect(
      await started.database.db.select().from(itemShares),
      `${userSourceId} ${meetingSourceId}: no item share created by a refused POST`,
    ).toEqual([]);
    expect(
      await started.database.db.select().from(extractionRuns),
      `${userSourceId} ${meetingSourceId}: no run created by a refused POST`,
    ).toEqual([]);
  }

  // A real recipient of the meeting's shares where it has one (the open
  // meeting has d2), otherwise any identifier.
  async function shareRecipientIdOf(
    started: Awaited<ReturnType<typeof start>>,
    meetingSourceId: string,
  ): Promise<string> {
    return meetingSourceId === 'meeting-test-open'
      ? started.userIdOf('user-test-d2')
      : randomUUID();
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

    const openId = started.meetingIdOf('meeting-test-open');
    const recipientId = await started.userIdOf('user-test-d2');
    const sharesBefore = (await snapshotMeetingTables(started.database.db))
      .shares;
    expect(sharesBefore.length).toBeGreaterThan(0);
    // A participant who is not the owner: access without the right to revoke.
    const participant = await started.agentOf('user-test-g3');
    const ids = { itemRecipientId: await started.userIdOf('user-test-g5') };
    for (const route of MEETING_ROUTES) {
      const withoutCookie = await callRoute(
        request(started.server),
        route,
        concretePathOf(route, openId, recipientId, started.itemIdOf(openId)),
        ids,
      );
      expect(withoutCookie.status, documentedLabel(route)).toBe(401);
      expect(withoutCookie.body.code, documentedLabel(route)).toBe(
        'no_current_user',
      );

      // The list is reachable: with access, the same route does not answer 404.
      const withAccess = await callRoute(
        participant,
        route,
        concretePathOf(route, openId, recipientId, started.itemIdOf(openId)),
        ids,
      );
      expect(withAccess.status, documentedLabel(route)).toBe(
        route.reachableStatus,
      );
    }

    expect((await snapshotMeetingTables(started.database.db)).shares).toEqual(
      sharesBefore,
    );
  });

  it('MEET-R11: the list covers every documented route that carries a meeting or an item identifier', async () => {
    const started = await start();
    const document = createOpenApiDocument(started.app);
    const documented = Object.entries(document.paths)
      .filter(
        ([path]) => path.includes('{meetingId}') || path.includes('{itemId}'),
      )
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
