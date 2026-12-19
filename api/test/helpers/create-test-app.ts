import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.js';
import type { Config } from '../../src/core/config/config.js';

// A literal, so that the integration tests do not depend on parseConfig.
// P1 never opens a connection: the URL only has to be well formed.
export function createTestConfig(): Config {
  return Object.freeze({
    databaseUrl:
      process.env.DATABASE_URL ??
      'postgres://snitch:snitch@localhost:5432/snitch_test',
    apiPort: 0,
    dataDir: './data',
    logLevel: 'error',
  });
}

// Builds the application as main.ts does, plus optional test-only controllers.
export async function createTestApp(
  testControllers: Type<unknown>[] = [],
): Promise<NestExpressApplication> {
  const config = createTestConfig();
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.forRoot(config)],
    controllers: testControllers,
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app, config);
  await app.init();
  return app;
}
