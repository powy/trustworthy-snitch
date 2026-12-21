import { Module } from '@nestjs/common';
import { ItemSharesController } from './item-shares.controller.js';
import { MyActionsController } from './my-actions.controller.js';
import { SharedItemsController } from './shared-items.controller.js';

@Module({
  controllers: [
    ItemSharesController,
    SharedItemsController,
    MyActionsController,
  ],
})
export class SharingModule {}
