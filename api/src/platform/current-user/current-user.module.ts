import { DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { Config } from '../../core/config/config.js';
import { AUTH_CONFIG } from './auth-config.js';
import { AuthController } from './auth.controller.js';
import { CurrentUserGuard } from './current-user.guard.js';
import { SessionController } from './session.controller.js';

@Module({})
export class CurrentUserModule {
  static forRoot(config: Config): DynamicModule {
    return {
      module: CurrentUserModule,
      controllers: [AuthController, SessionController],
      providers: [
        { provide: AUTH_CONFIG, useValue: { webOrigin: config.webOrigin } },
        { provide: APP_GUARD, useClass: CurrentUserGuard },
      ],
    };
  }
}
