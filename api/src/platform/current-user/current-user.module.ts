import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { CurrentUserGuard } from './current-user.guard.js';
import { SessionController } from './session.controller.js';

@Module({
  controllers: [SessionController],
  providers: [{ provide: APP_GUARD, useClass: CurrentUserGuard }],
})
export class CurrentUserModule {}
