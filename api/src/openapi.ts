import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { writeFile } from 'node:fs/promises';
import { AppModule } from './app.module.js';
import { configureApp } from './app.js';
import { parseConfig } from './core/config/config.js';
import {
  createOpenApiDocument,
  serializeOpenApiDocument,
} from './core/openapi/openapi.js';

// Builds the application without listening. Generating the document never
// opens a connection, so the URL only has to be well formed.
const config = parseConfig({
  DATABASE_URL: 'postgres://openapi@localhost/openapi',
});
const app = await NestFactory.create<NestExpressApplication>(
  AppModule.forRoot(config),
  { logger: false },
);
configureApp(app, config);
await app.init();

const openApiFile = new URL('../openapi.json', import.meta.url);
await writeFile(
  openApiFile,
  serializeOpenApiDocument(createOpenApiDocument(app)),
);
await app.close();
