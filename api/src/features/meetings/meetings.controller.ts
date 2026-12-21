import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty } from '@nestjs/swagger';
import type { Database } from '../../core/database/database.js';
import { DATABASE } from '../../core/database/database.module.js';
import { CurrentUserParam } from '../../platform/current-user/current-user.decorator.js';
import type { CurrentUser } from '../../platform/current-user/current-user.js';
import { listedMeetingOf, type ListedMeeting } from './meeting-list.js';
import { listMeetingRowsVisibleTo } from './meetings.repository.js';

class ListedMeetingResponse {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  startedAt!: string;

  @ApiProperty({ type: Number })
  durationMinutes!: number;

  @ApiProperty()
  organizationName!: string;

  @ApiProperty()
  ownerName!: string;

  @ApiProperty({ enum: ['member', 'outside'] })
  access!: 'member' | 'outside';

  @ApiProperty({ enum: ['participant', 'shared'] })
  accessReason!: 'participant' | 'shared';
}

class MeetingsResponse {
  @ApiProperty({ type: [ListedMeetingResponse] })
  meetings!: ListedMeetingResponse[];
}

function isListed(meeting: ListedMeeting | null): meeting is ListedMeeting {
  return meeting !== null;
}

@Controller('meetings')
export class MeetingsController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get()
  @ApiOperation({
    operationId: 'listMeetings',
    summary: 'The meetings the current user may see, most recent first',
  })
  @ApiOkResponse({ type: MeetingsResponse })
  async listMeetings(
    @CurrentUserParam() currentUser: CurrentUser,
  ): Promise<MeetingsResponse> {
    const rows = await listMeetingRowsVisibleTo(this.db, currentUser.id);
    return {
      meetings: rows
        .map((row) => listedMeetingOf(currentUser, row))
        .filter(isListed),
    };
  }
}
