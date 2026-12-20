import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.js';
import type { Config } from '../../src/core/config/config.js';
import { testServerUrl } from './test-database.js';

// A literal, so that the integration tests do not depend on parseConfig.
export function createTestConfig(): Config {
  return Object.freeze({
    databaseUrl: testServerUrl(),
    apiPort: 0,
    dataDir: './data',
    logLevel: 'error',
    replayDelayMs: 50,
    extractor: 'replay',
    llm: null,
    seedDemoPassword: 'demo-password',
    webOrigin: 'http://localhost:5173',
  });
}

// Builds the application as main.ts does, plus optional test-only controllers.
export async function createTestApp(
  testControllers: Type<unknown>[] = [],
  configOverrides: Partial<Config> = {},
  providerOverrides: ReadonlyArray<
    Readonly<{ token: symbol; value: unknown }>
  > = [],
): Promise<NestExpressApplication> {
  const config = Object.freeze({ ...createTestConfig(), ...configOverrides });
  const builder = Test.createTestingModule({
    imports: [AppModule.forRoot(config)],
    controllers: testControllers,
  });
  for (const override of providerOverrides) {
    builder.overrideProvider(override.token).useValue(override.value);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  return app;
}
