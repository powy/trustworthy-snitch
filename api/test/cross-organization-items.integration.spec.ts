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
}>;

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

// The documented operations whose 2xx JSON response has an `items` property or
// a `reviewState` property (one item).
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

  it('AGENTS rule 6: every route that answers items refuses an outside recipient with a 404 that carries no item', async () => {
    const started = await start();
    const meetingId = started.meetingIdOf(EXTRACT_MEETING);
    const member = await started.agentOf('user-test-g3');
    expect((await startRun(member, meetingId)).status).toBe(202);
    expect((await waitForRunToFinish(member, meetingId)).status).toBe('done');
    const itemId = itemWithText(
      await listedItemsOf(member, meetingId),
      EXTRACT_ITEM_TEXTS.supplierSheet,
    ).id;
    const outsideRecipient = await started.agentOf('user-test-d2');

    for (const route of ITEM_ROUTES) {
      const path = route.path
        .replace(':meetingId', meetingId)
        .replace(':itemId', itemId);
      const withAccess = await callRoute(member, route, path);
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

      expect(refused.status, documentedLabel(route)).toBe(404);
      expect(refused.body.code, documentedLabel(route)).toBe('not_found');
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
