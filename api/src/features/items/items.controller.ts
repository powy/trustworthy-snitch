import { Controller, Get, Inject, Param } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProperty,
} from '@nestjs/swagger';
import type { Database } from '../../core/database/database.js';
import { DATABASE } from '../../core/database/database.module.js';
import { CurrentUserParam } from '../../platform/current-user/current-user.decorator.js';
import type { CurrentUser } from '../../platform/current-user/current-user.js';
import { MeetingIdPipe } from '../../platform/meeting-access/meeting-id.js';
import { requireMeetingMemberAccess } from '../../platform/meeting-access/require-meeting-access.js';
import { MeetingItemResponse } from './item-openapi.js';
import { itemResponseOf, type ItemResponse } from './item-response.js';
import { listMeetingItemRows } from './items.repository.js';

class MeetingItemsResponse {
  @ApiProperty({ type: [MeetingItemResponse] })
  items!: MeetingItemResponse[];
}

@Controller('meetings/:meetingId/items')
export class ItemsController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get()
  @ApiOperation({
    operationId: 'listMeetingItems',
    summary: 'The actions and decisions of a meeting the user takes part in',
  })
  @ApiParam({ name: 'meetingId', type: String, format: 'uuid' })
  @ApiOkResponse({ type: MeetingItemsResponse })
  async listMeetingItems(
    @CurrentUserParam() currentUser: CurrentUser,
    @Param('meetingId', MeetingIdPipe) meetingId: string,
  ): Promise<{ items: ItemResponse[] }> {
    await requireMeetingMemberAccess(this.db, currentUser, meetingId);
    const rows = await listMeetingItemRows(this.db, meetingId);
    return { items: rows.map(itemResponseOf) };
  }
}
