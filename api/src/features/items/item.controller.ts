import { Body, Controller, Inject, Param, Patch } from '@nestjs/common';
import {
  ApiBody,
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
import { requireMeetingMemberAccess } from '../../platform/meeting-access/require-meeting-access.js';
import {
  actionStatusSchema,
  dueDateSchema,
  dueTextSchema,
  itemTextSchema,
} from './item-bodies.js';
import { ItemIdPipe } from './item-id.js';
import { MeetingItemResponse } from './item-openapi.js';
import {
  parseOwnerRequest,
  planItemPatch,
  type OwnerCandidates,
} from './item-patch.js';
import { itemResponseOf, type ItemResponse } from './item-response.js';
import {
  findItemForPatch,
  findItemRow,
  findOwnerCandidates,
  updateItem,
} from './items.repository.js';

// ITEM-R1, ITEM-R3, ITEM-R8, ITEM-R9: a strict body with at least one of the
// six fields (a null deadline counts). The owner stays unknown here: a
// malformed owner answers 422 invalid_owner (ITEM-R4), not 400.
const updateItemBodySchema = z
  .strictObject({
    text: itemTextSchema.optional(),
    owner: z.unknown().optional(),
    reviewState: z.enum(['proposed', 'validated', 'rejected']).optional(),
    dueText: dueTextSchema.optional(),
    dueDate: dueDateSchema.optional(),
    actionStatus: actionStatusSchema.optional(),
  })
  .refine(
    (body) =>
      body.text !== undefined ||
      body.owner !== undefined ||
      body.reviewState !== undefined ||
      body.dueText !== undefined ||
      body.dueDate !== undefined ||
      body.actionStatus !== undefined,
  );

class UpdateItemOwnerBody {
  @ApiProperty({ type: String, format: 'uuid', required: false })
  userId?: string;

  @ApiProperty({ type: String, format: 'uuid', required: false })
  externalParticipantId?: string;

  @ApiProperty({ type: String, minLength: 1, maxLength: 200, required: false })
  name?: string;
}

class UpdateItemBody {
  @ApiProperty({ type: String, minLength: 1, maxLength: 2000, required: false })
  text?: string;

  // Exactly one of its three keys.
  @ApiProperty({ type: UpdateItemOwnerBody, required: false })
  owner?: UpdateItemOwnerBody;

  @ApiProperty({
    enum: ['proposed', 'validated', 'rejected'],
    required: false,
  })
  reviewState?: 'proposed' | 'validated' | 'rejected';

  // Actions only; null clears it.
  @ApiProperty({
    type: String,
    minLength: 1,
    maxLength: 200,
    nullable: true,
    required: false,
  })
  dueText?: string | null;

  // YYYY-MM-DD, actions only; null clears it.
  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    required: false,
  })
  dueDate?: string | null;

  @ApiProperty({ enum: ['open', 'done', 'dropped'], required: false })
  actionStatus?: 'open' | 'done' | 'dropped';
}

const NO_OWNER_CANDIDATES: OwnerCandidates = {
  userIds: new Set(),
  externalParticipantIds: new Set(),
};

@Controller('items')
export class ItemController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Patch(':itemId')
  @ApiOperation({
    operationId: 'updateItem',
    summary:
      'Change the text, the owner, the deadline, the status or the review state of an item',
  })
  @ApiParam({ name: 'itemId', type: String, format: 'uuid' })
  @ApiBody({ type: UpdateItemBody })
  @ApiOkResponse({ type: MeetingItemResponse })
  async updateItem(
    @CurrentUserParam() currentUser: CurrentUser,
    @Param('itemId', ItemIdPipe) itemId: string,
    @Body(new ZodValidationPipe(updateItemBodySchema))
    body: z.output<typeof updateItemBodySchema>,
  ): Promise<ItemResponse> {
    const item = await findItemForPatch(this.db, itemId);
    if (item === null) {
      throw new ProblemError('not_found');
    }
    await requireMeetingMemberAccess(this.db, currentUser, item.meetingId);

    const owner =
      body.owner === undefined ? undefined : parseOwnerRequest(body.owner);
    if (owner === null) {
      throw new ProblemError('invalid_owner');
    }
    const ownerCandidates =
      owner === undefined
        ? NO_OWNER_CANDIDATES
        : await findOwnerCandidates(this.db, item, owner);
    const plan = planItemPatch(
      item,
      {
        text: body.text,
        owner,
        reviewState: body.reviewState,
        dueText: body.dueText,
        dueDate: body.dueDate,
        actionStatus: body.actionStatus,
      },
      ownerCandidates,
      { userId: currentUser.id, now: new Date() },
    );
    if (plan.kind === 'invalid_owner') {
      throw new ProblemError('invalid_owner');
    }
    if (plan.kind === 'not_an_action') {
      throw new ProblemError('not_an_action');
    }
    await updateItem(this.db, item, plan.changes);

    const row = await findItemRow(this.db, itemId);
    if (row === null) {
      throw new ProblemError('not_found');
    }
    return itemResponseOf(row);
  }
}
