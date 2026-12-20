import { Module } from '@nestjs/common';
import { ColleaguesController } from './colleagues.controller.js';
import { UsersController } from './users.controller.js';

@Module({ controllers: [UsersController, ColleaguesController] })
export class UsersModule {}
