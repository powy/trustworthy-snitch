import type { NestExpressApplication } from '@nestjs/platform-express';
import type { OpenAPIObject } from '@nestjs/swagger';
import type request from 'supertest';
import { createOpenApiDocument } from '../src/core/openapi/openapi.js';
import { itemSources, items } from '../src/db/schema.js';
import {
  EXTRACT_ITEM_TEXTS,
  EXTRACT_MEETING,
  startExtractionApp,
  startRun,
  waitForRunToFinish,
} from './helpers/extraction-data.js';
import {
  itemRowOf,
  itemWithText,
  listedItemsOf,
} from './helpers/items-fixtures.js';
import { createTestResources } from './helpers/test-resources.js';

type ItemRoute = Readonly<{
  method: 'get' | 'patch' | 'post';
  path: string;
  // Sent as the JSON body when present.
  body?: Readonly<Record<string, unknown>>;
  // What a member gets: 200 unless the route creates.
  reachableStatus?: number;
  // The item text a member's answer carries: the supplier sheet's unless the
  // route answers the item it created from the body.
  carriedText?: string;
  // The source id of the user with access who calls the route: g3, a
  // participant of the extract meeting, unless the route answers the items
  // shared with a user.
  accessCallerSourceId?: string;
  // What the outside recipient gets: 404 unless the route answers the items
  // of the caller, who then receives a 200 without any item.
  refusedStatus?: number;
}>;

const OUTSIDE_RECIPIENT = 'user-test-d2';

const ADDED_ITEM_TEXT = 'Vérifier la carbonatation des fûts';

// AGENTS.md rule 6: a user outside a meeting's organization never receives its
// items. Every route that answers items is in this list; the test below fails
// when a documented route whose response carries items is missing from it.
export const ITEM_ROUTES: readonly ItemRoute[] = [
  { method: 'get', path: '/api/meetings/:meetingId/items' },
  {
    method: 'patch',
    path: '/api/items/:itemId',
    body: { reviewState: 'validated' },
  },
  {
    method: 'post',
    path: '/api/meetings/:meetingId/items',
    body: {
      type: 'decision',
      text: ADDED_ITEM_TEXT,
      owner: { name: 'Gaëtan Invité' },
    },
    reachableStatus: 201,
    carriedText: ADDED_ITEM_TEXT,
  },
  // SHARE-R9: the supplier sheet is shared with g5, who has no access to the
  // meeting. d2 holds a meeting share, in another organization: none of the
  // items shared with g5 reaches them.
  {
    method: 'get',
    path: '/api/shared-items',
    accessCallerSourceId: 'user-test-g5',
    refusedStatus: 200,
  },
  // SHARE-R9: g3 owns the supplier sheet by extraction. d2 gets 200 with no
  // item: the actions it owns are looked up in its own organization only.
  { method: 'get', path: '/api/my-actions', refusedStatus: 200 },
];

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

type RouteCaller = Record<ItemRoute['method'], (path: string) => request.Test>;

// Sends the route's body when it has one.
function callRoute(
  caller: RouteCaller,
  route: ItemRoute,
  path: string,
): request.Test {
  const pending = caller[route.method](path);
  return route.body === undefined ? pending : pending.send(route.body);
}

function documentedLabel(route: ItemRoute): string {
  return `${route.method.toUpperCase()} ${route.path.replace(/:(\w+)/g, '{$1}')}`;
}

// The documented operations whose 2xx JSON response has an `items` property, an
// `actions` property (SHARE-R9: the list of my actions answers items under
// `actions`) or a `reviewState` property (one item).
function documentedItemOperations(document: OpenAPIObject): string[] {
  const schemas = document.components?.schemas ?? {};
  const operations: string[] = [];
  for (const [path, pathItem] of Object.entries(document.paths)) {
    for (const method of HTTP_METHODS) {
      const operation = pathItem[method];
      for (const [status, response] of Object.entries(
        operation?.responses ?? {},
      )) {
        if (
          !status.startsWith('2') ||
          response === undefined ||
          '$ref' in response
        ) {
          continue;
        }
        const schema = response.content?.['application/json']?.schema;
        if (schema === undefined) {
          continue;
        }
        const resolved =
          '$ref' in schema
            ? schemas[schema.$ref.replace('#/components/schemas/', '')]
            : schema;
        if (
          resolved !== undefined &&
          !('$ref' in resolved) &&
          resolved.properties !== undefined &&
          ('items' in resolved.properties ||
            'actions' in resolved.properties ||
            'reviewState' in resolved.properties)
        ) {
          operations.push(`${method.toUpperCase()} ${path}`);
        }
      }
    }
  }
  return [...new Set(operations)].sort();
}

describe('the items of a meeting across organizations', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  async function start() {
    const started = await startExtractionApp(resources);
    app = started.app;
    return started;
  }

  it('SHARE-R9, AGENTS rule 6: every route that answers items gives them to the caller with access and refuses an outside recipient, with no item', async () => {
    const started = await start();
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);
    const member = await started.agentOf('user-test-g3');
    expect((await startRun(member, meetingId)).status).toBe(202);
    expect((await waitForRunToFinish(member, meetingId)).status).toBe('done');
    const itemId = itemWithText(
      await listedItemsOf(member, meetingId),
      EXTRACT_ITEM_TEXTS.supplierSheet,
    ).id;
    const sharing = await member
      .post(`/api/items/${itemId}/shares`)
      .send({ userId: await started.userIdOf('user-test-g5') });
    expect(sharing.status).toBe(204);
    const outsideRecipient = await started.agentOf(OUTSIDE_RECIPIENT);

    for (const route of ITEM_ROUTES) {
      const path = route.path
        .replace(':meetingId', meetingId)
        .replace(':itemId', itemId);
      const withAccess = await callRoute(
        await started.agentOf(route.accessCallerSourceId ?? 'user-test-g3'),
        route,
        path,
      );
      expect(withAccess.status, documentedLabel(route)).toBe(
        route.reachableStatus ?? 200,
      );
      expect(JSON.stringify(withAccess.body)).toContain(
        route.carriedText ?? EXTRACT_ITEM_TEXTS.supplierSheet,
      );

      const rowBefore = await itemRowOf(started.database.db, itemId);
      const itemsBefore = await started.database.db.select().from(items);
      const sourcesBefore = await started.database.db
        .select()
        .from(itemSources);

      const refused = await callRoute(outsideRecipient, route, path);

      const refusedStatus = route.refusedStatus ?? 404;
      expect(refused.status, documentedLabel(route)).toBe(refusedStatus);
      if (refusedStatus === 404) {
        expect(refused.body.code, documentedLabel(route)).toBe('not_found');
      }
      const refusedText = JSON.stringify(refused.body);
      for (const itemText of [
        ...Object.values(EXTRACT_ITEM_TEXTS),
        ADDED_ITEM_TEXT,
      ]) {
        expect(refusedText, documentedLabel(route)).not.toContain(itemText);
      }
      expect(
        await itemRowOf(started.database.db, itemId),
        documentedLabel(route),
      ).toEqual(rowBefore);
      // A refused POST creates no item.
      expect(
        await started.database.db.select().from(items),
        documentedLabel(route),
      ).toEqual(itemsBefore);
      expect(
        await started.database.db.select().from(itemSources),
        documentedLabel(route),
      ).toEqual(sourcesBefore);
    }
  });

  it('AGENTS rule 6: the list covers every documented route whose response has items', async () => {
    const started = await start();

    const documented = documentedItemOperations(
      createOpenApiDocument(started.app),
    );

    expect(documented).toEqual(ITEM_ROUTES.map(documentedLabel).sort());
  });
});
