import { Body, Controller, Get, Inject, Param, Post } from '@nestjs/common';
import {
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProperty,
} from '@nestjs/swagger';
import { z } from 'zod';
import type { Database } from '../../core/database/database.js';
import { DATABASE } from '../../core/database/database.module.js';
import { ProblemError } from '../../core/problem-details/problem-details.js';
import { ZodValidationPipe } from '../../core/validation/zod-validation.pipe.js';
import { CurrentUserParam } from '../../platform/current-user/current-user.decorator.js';
import type { CurrentUser } from '../../platform/current-user/current-user.js';
import { MeetingIdPipe } from '../../platform/meeting-access/meeting-id.js';
import { requireMeetingMemberAccess } from '../../platform/meeting-access/require-meeting-access.js';
import { dueDateSchema, dueTextSchema, itemTextSchema } from './item-bodies.js';
import { MeetingItemResponse } from './item-openapi.js';
import { parseOwnerRequest } from './item-patch.js';
import { itemResponseOf, type ItemResponse } from './item-response.js';
import {
  findExistingTurnIndexes,
  findItemRow,
  findOwnerCandidates,
  insertItem,
  listMeetingItemRows,
} from './items.repository.js';
import { planNewItem } from './new-item.js';

const SOURCE_TURNS_MAX_COUNT = 100;

// ITEM-R10: a strict body. The owner stays unknown but required: a malformed
// owner answers 422 invalid_owner (ITEM-R4), a missing one 400. There is no
// status key: an added action starts open.
const createItemBodySchema = z.strictObject({
  type: z.enum(['action', 'decision']),
  text: itemTextSchema,
  owner: z.unknown().refine((owner) => owner !== undefined),
  dueText: dueTextSchema.optional(),
  dueDate: dueDateSchema.optional(),
  sourceTurns: z
    .array(z.int().min(0))
    .max(SOURCE_TURNS_MAX_COUNT)
    .refine((turns) => new Set(turns).size === turns.length)
    .optional(),
});

class CreateItemOwnerBody {
  @ApiProperty({ type: String, format: 'uuid', required: false })
  userId?: string;

  @ApiProperty({ type: String, format: 'uuid', required: false })
  externalParticipantId?: string;

  @ApiProperty({ type: String, minLength: 1, maxLength: 200, required: false })
  name?: string;
}

class CreateItemBody {
  @ApiProperty({ enum: ['action', 'decision'] })
  type!: 'action' | 'decision';

  @ApiProperty({ type: String, minLength: 1, maxLength: 2000 })
  text!: string;

  // Exactly one of its three keys.
  @ApiProperty({ type: CreateItemOwnerBody })
  owner!: CreateItemOwnerBody;

  // Actions only.
  @ApiProperty({
    type: String,
    minLength: 1,
    maxLength: 200,
    nullable: true,
    required: false,
  })
  dueText?: string | null;

  // YYYY-MM-DD, actions only.
  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    required: false,
  })
  dueDate?: string | null;

  // Indexes of transcript turns, without duplicates.
  @ApiProperty({
    type: [Number],
    minimum: 0,
    maxItems: SOURCE_TURNS_MAX_COUNT,
    uniqueItems: true,
    required: false,
  })
  sourceTurns?: number[];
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

  @Post()
  @ApiOperation({
    operationId: 'createItem',
    summary: 'Add an action or a decision to a meeting by hand',
  })
  @ApiParam({ name: 'meetingId', type: String, format: 'uuid' })
  @ApiBody({ type: CreateItemBody })
  @ApiCreatedResponse({ type: MeetingItemResponse })
  async createItem(
    @CurrentUserParam() currentUser: CurrentUser,
    @Param('meetingId', MeetingIdPipe) meetingId: string,
    @Body(new ZodValidationPipe(createItemBodySchema))
    body: z.output<typeof createItemBodySchema>,
  ): Promise<ItemResponse> {
    await requireMeetingMemberAccess(this.db, currentUser, meetingId);
    const meeting = { organizationId: currentUser.organization.id, meetingId };

    const owner = parseOwnerRequest(body.owner);
    if (owner === null) {
      throw new ProblemError('invalid_owner');
    }
    const sourceTurns = body.sourceTurns ?? [];
    const ownerCandidates = await findOwnerCandidates(this.db, meeting, owner);
    const existingTurnIndexes = await findExistingTurnIndexes(
      this.db,
      meetingId,
      sourceTurns,
    );
    const plan = planNewItem(
      {
        type: body.type,
        text: body.text,
        owner,
        dueText: body.dueText,
        dueDate: body.dueDate,
        sourceTurns,
      },
      ownerCandidates,
      existingTurnIndexes,
      { userId: currentUser.id, now: new Date() },
    );
    if (plan.kind !== 'item') {
      throw new ProblemError(plan.kind);
    }
    const itemId = await insertItem(this.db, meeting, plan.item);

    const row = await findItemRow(this.db, itemId);
    if (row === null) {
      throw new ProblemError('not_found');
    }
    return itemResponseOf(row);
  }
}
