import { DynamicModule, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { Config } from './core/config/config.js';
import { DatabaseModule } from './core/database/database.module.js';
import { HealthController } from './core/health/health.controller.js';
import { createLoggerParams } from './core/logging/logging.js';
import { ExtractionModule } from './features/extraction/extraction.module.js';
import { ItemsModule } from './features/items/items.module.js';
import { MeetingsModule } from './features/meetings/meetings.module.js';
import { SharingModule } from './features/sharing/sharing.module.js';
import { CurrentUserModule } from './platform/current-user/current-user.module.js';
import { DataLoadingModule } from './platform/data-loading/data-loading.module.js';
import { UsersModule } from './platform/users/users.module.js';

@Module({})
export class AppModule {
  static forRoot(config: Config): DynamicModule {
    return {
      module: AppModule,
      imports: [
        LoggerModule.forRoot(createLoggerParams(config)),
        DatabaseModule.forRoot(config),
        DataLoadingModule,
        CurrentUserModule.forRoot(config),
        UsersModule,
        MeetingsModule,
        ExtractionModule.forRoot(config),
        ItemsModule,
        SharingModule,
      ],
      controllers: [HealthController],
    };
  }
}
