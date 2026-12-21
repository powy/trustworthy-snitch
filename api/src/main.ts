import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app.js';
import { ConfigError, loadConfig, type Config } from './core/config/config.js';

function loadConfigOrExit(): Config {
  try {
    return loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}

const config = loadConfigOrExit();
const app = await NestFactory.create<NestExpressApplication>(
  AppModule.forRoot(config),
  { bufferLogs: true },
);
configureApp(app);
// Ends the database pool on SIGTERM.
app.enableShutdownHooks();
await app.listen(config.apiPort);
