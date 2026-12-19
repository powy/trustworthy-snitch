import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Config } from './core/config/config.js';

export function configureApp(
  app: NestExpressApplication,
  _config: Config,
): void {
  app.setGlobalPrefix('api');
}
