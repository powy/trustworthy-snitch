import { Module } from '@nestjs/common';
import { ItemController } from './item.controller.js';
import { ItemsController } from './items.controller.js';

@Module({ controllers: [ItemsController, ItemController] })
export class ItemsModule {}
