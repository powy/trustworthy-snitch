import { DynamicModule, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { Config } from './core/config/config.js';
import { DatabaseModule } from './core/database/database.module.js';
import { HealthController } from './core/health/health.controller.js';
import { createLoggerParams } from './core/logging/logging.js';
import { DataLoadingModule } from './platform/data-loading/data-loading.module.js';

@Module({})
export class AppModule {
  static forRoot(config: Config): DynamicModule {
    return {
      module: AppModule,
      imports: [
        LoggerModule.forRoot(createLoggerParams(config)),
        DatabaseModule.forRoot(config),
        DataLoadingModule,
      ],
      controllers: [HealthController],
    };
  }
}
