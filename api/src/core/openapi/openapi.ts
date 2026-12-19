import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
} from '@nestjs/swagger';

const OPENAPI_PAGE_PATH = 'docs';

export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const options = new DocumentBuilder()
    .setTitle('Trustworthy Snitch API')
    .setVersion('1.0.0')
    .build();
  return SwaggerModule.createDocument(app, options);
}

export function serveOpenApiPage(
  app: INestApplication,
  document: OpenAPIObject,
): void {
  // Outside the /api prefix, so the rules of the API routes do not apply to it.
  SwaggerModule.setup(OPENAPI_PAGE_PATH, app, document);
}

// By code point, never by locale: the same bytes on every machine.
function compareCodePoints(first: string, second: string): number {
  if (first < second) {
    return -1;
  }
  if (first > second) {
    return 1;
  }
  return 0;
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([firstKey], [secondKey]) =>
          compareCodePoints(firstKey, secondKey),
        )
        .map(([key, entry]) => [key, sortKeysDeep(entry)]),
    );
  }
  return value;
}

// Same document, same bytes: the generated client is checked against it.
export function serializeOpenApiDocument(document: OpenAPIObject): string {
  return `${JSON.stringify(sortKeysDeep(document), null, 2)}\n`;
}
