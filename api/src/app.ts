import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import type { Config } from './core/config/config.js';
import {
  createOpenApiDocument,
  serveOpenApiPage,
} from './core/openapi/openapi.js';
import { ProblemDetailsFilter } from './core/problem-details/problem-details.filter.js';

export function configureApp(
  app: NestExpressApplication,
  _config: Config,
): void {
  app.useLogger(app.get(Logger));
  app.use(helmet());
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new ProblemDetailsFilter());
  serveOpenApiPage(app, createOpenApiDocument(app));
}
