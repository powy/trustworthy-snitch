import { Module } from '@nestjs/common';
import { ItemSharesController } from './item-shares.controller.js';

@Module({ controllers: [ItemSharesController] })
export class SharingModule {}
