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
import { itemResponseOf, type ItemResponse } from './item-response.js';
import { listMeetingItemRows } from './items.repository.js';

class MeetingItemOwnerResponse {
  @ApiProperty({ enum: ['user', 'external', 'name'] })
  kind!: 'user' | 'external' | 'name';

  // Present for the kinds user and external.
  @ApiProperty({ type: String, format: 'uuid', required: false })
  id?: string;

  @ApiProperty()
  name!: string;
}

class MeetingItemEditorResponse {
  @ApiProperty()
  name!: string;
}

class MeetingItemResponse {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['action', 'decision'] })
  type!: 'action' | 'decision';

  @ApiProperty()
  text!: string;

  @ApiProperty({ type: MeetingItemOwnerResponse })
  owner!: MeetingItemOwnerResponse;

  @ApiProperty()
  ownerIsDefault!: boolean;

  @ApiProperty({ type: String, nullable: true })
  dueText!: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  dueDate!: string | null;

  @ApiProperty({
    type: String,
    // OpenAPI 3.0: a nullable enum lists null among its values, or the
    // generated client drops the null.
    enum: ['open', 'done', 'dropped', null],
    nullable: true,
  })
  actionStatus!: 'open' | 'done' | 'dropped' | null;

  @ApiProperty({ enum: ['proposed', 'validated', 'rejected'] })
  reviewState!: 'proposed' | 'validated' | 'rejected';

  @ApiProperty({ enum: ['machine', 'human'] })
  origin!: 'machine' | 'human';

  @ApiProperty()
  newerExtraction!: boolean;

  @ApiProperty({ type: [Number] })
  sourceTurns!: number[];

  @ApiProperty({ type: MeetingItemEditorResponse, nullable: true })
  lastEditedBy!: MeetingItemEditorResponse | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastEditedAt!: string | null;
}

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
