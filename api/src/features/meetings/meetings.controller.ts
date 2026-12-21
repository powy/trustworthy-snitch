import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
} from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProperty,
} from '@nestjs/swagger';
import type { Database } from '../../core/database/database.js';
import { DATABASE } from '../../core/database/database.module.js';
import { ProblemError } from '../../core/problem-details/problem-details.js';
import { CurrentUserParam } from '../../platform/current-user/current-user.decorator.js';
import type { CurrentUser } from '../../platform/current-user/current-user.js';
import { MeetingIdPipe } from '../../platform/meeting-access/meeting-id.js';
import { requireMeetingAccess } from '../../platform/meeting-access/require-meeting-access.js';
import { meetingDetailOf, type MeetingDetail } from './meeting-detail.js';
import { listedMeetingOf, type ListedMeeting } from './meeting-list.js';
import {
  deleteMeetingShare,
  findMeetingDetailRows,
  findMeetingOwnerId,
  listMeetingRowsVisibleTo,
  listTranscriptTurns,
  type TranscriptTurn,
} from './meetings.repository.js';
import { canRevokeMeetingShare } from './share-revocation.js';
import { ShareUserIdPipe } from './share-user-id.js';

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

class MeetingOwnerResponse {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

class MeetingParticipantResponse {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  title!: string | null;
}

class MeetingExternalParticipantResponse {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  company!: string | null;

  @ApiProperty({ type: String, nullable: true })
  title!: string | null;
}

class MeetingShareResponse {
  @ApiProperty({ type: String, format: 'uuid' })
  userId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  outsideOrganization!: boolean;
}

class TranscriptTurnResponse {
  @ApiProperty({ type: Number })
  index!: number;

  @ApiProperty()
  speaker!: string;

  @ApiProperty({ type: Number })
  startSeconds!: number;

  @ApiProperty({ type: Number })
  endSeconds!: number;

  @ApiProperty()
  text!: string;
}

class TranscriptResponse {
  @ApiProperty({ type: [TranscriptTurnResponse] })
  turns!: TranscriptTurnResponse[];
}

class MeetingDetailResponse {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  startedAt!: string;

  @ApiProperty({ type: Number })
  durationMinutes!: number;

  @ApiProperty({ type: [String] })
  languages!: string[];

  @ApiProperty({ enum: ['assistant', 'import'] })
  source!: 'assistant' | 'import';

  @ApiProperty()
  organizationName!: string;

  @ApiProperty({ type: MeetingOwnerResponse })
  owner!: MeetingOwnerResponse;

  @ApiProperty({ enum: ['member', 'outside'] })
  access!: 'member' | 'outside';

  @ApiProperty({ enum: ['participant', 'shared'] })
  accessReason!: 'participant' | 'shared';

  @ApiProperty({ type: [MeetingParticipantResponse] })
  participants!: MeetingParticipantResponse[];

  @ApiProperty({ type: [MeetingExternalParticipantResponse] })
  externalParticipants!: MeetingExternalParticipantResponse[];

  // Present for member access only (MEET-R6, MEET-R7).
  @ApiProperty({ type: [MeetingShareResponse], required: false })
  shares?: MeetingShareResponse[];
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

  @Get(':meetingId')
  @ApiOperation({
    operationId: 'getMeeting',
    summary: 'One meeting the current user may see',
  })
  @ApiParam({ name: 'meetingId', type: String, format: 'uuid' })
  @ApiOkResponse({ type: MeetingDetailResponse })
  async getMeeting(
    @CurrentUserParam() currentUser: CurrentUser,
    @Param('meetingId', MeetingIdPipe) meetingId: string,
  ): Promise<MeetingDetail> {
    const granted = await requireMeetingAccess(this.db, currentUser, meetingId);
    const rows = await findMeetingDetailRows(this.db, meetingId);
    if (rows === null) {
      throw new ProblemError('not_found');
    }
    return meetingDetailOf(granted, rows);
  }

  @Get(':meetingId/transcript')
  @ApiOperation({
    operationId: 'getMeetingTranscript',
    summary: 'The transcript of a meeting the current user may see',
  })
  @ApiParam({ name: 'meetingId', type: String, format: 'uuid' })
  @ApiOkResponse({ type: TranscriptResponse })
  async getMeetingTranscript(
    @CurrentUserParam() currentUser: CurrentUser,
    @Param('meetingId', MeetingIdPipe) meetingId: string,
  ): Promise<{ turns: readonly TranscriptTurn[] }> {
    await requireMeetingAccess(this.db, currentUser, meetingId);
    return { turns: await listTranscriptTurns(this.db, meetingId) };
  }

  @Delete(':meetingId/shares/:userId')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'revokeMeetingShare',
    summary: 'The owner of a meeting revokes one of its shares',
  })
  @ApiParam({ name: 'meetingId', type: String, format: 'uuid' })
  @ApiParam({ name: 'userId', type: String, format: 'uuid' })
  @ApiNoContentResponse()
  async revokeMeetingShare(
    @CurrentUserParam() currentUser: CurrentUser,
    @Param('meetingId', MeetingIdPipe) meetingId: string,
    @Param('userId', ShareUserIdPipe) recipientUserId: string,
  ): Promise<void> {
    await requireMeetingAccess(this.db, currentUser, meetingId);
    const ownerId = await findMeetingOwnerId(this.db, meetingId);
    if (ownerId === null) {
      throw new ProblemError('not_found');
    }
    if (!canRevokeMeetingShare(currentUser, { ownerId })) {
      throw new ProblemError('not_meeting_owner');
    }
    const wasDeleted = await deleteMeetingShare(
      this.db,
      meetingId,
      recipientUserId,
    );
    if (!wasDeleted) {
      throw new ProblemError('not_found');
    }
  }
}
