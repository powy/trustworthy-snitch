import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import {
  createOpenApiDocument,
  serveOpenApiPage,
} from './core/openapi/openapi.js';
import { ProblemDetailsFilter } from './core/problem-details/problem-details.filter.js';

export function configureApp(app: NestExpressApplication): void {
  const logger = app.get(Logger);
  app.useLogger(logger);
  app.use(helmet());
  app.use(cookieParser());
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new ProblemDetailsFilter(logger));
  serveOpenApiPage(app, createOpenApiDocument(app));
}
