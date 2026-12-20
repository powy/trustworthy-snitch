import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBody,
  ApiNoContentResponse,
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
import { ItemIdPipe } from './item-id.js';
import { isValidShareRecipient } from './item-share.js';
import { ItemSharesResponse } from './share-openapi.js';
import {
  findItemForShare,
  findShareRecipient,
  insertItemShare,
  listItemShares,
  type ItemForShare,
} from './sharing.repository.js';

// SHARE-R2: a strict body; a missing or malformed userId answers 400.
const shareItemBodySchema = z.strictObject({ userId: z.uuid() });

class ShareItemBody {
  @ApiProperty({ type: String, format: 'uuid' })
  userId!: string;
}

type ItemSharesBody = Readonly<{
  shares: ReadonlyArray<
    Readonly<{
      userId: string;
      name: string;
      sharedBy: Readonly<{ name: string }>;
      sharedAt: string;
    }>
  >;
}>;

@Controller('items/:itemId/shares')
export class ItemSharesController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Post()
  @HttpCode(204)
  @ApiOperation({
    operationId: 'shareItem',
    summary: 'Share an item with a colleague',
  })
  @ApiParam({ name: 'itemId', type: String, format: 'uuid' })
  @ApiBody({ type: ShareItemBody })
  @ApiNoContentResponse()
  async shareItem(
    @CurrentUserParam() currentUser: CurrentUser,
    @Param('itemId', ItemIdPipe) itemId: string,
    @Body(new ZodValidationPipe(shareItemBodySchema))
    body: z.output<typeof shareItemBodySchema>,
  ): Promise<void> {
    const item = await this.requireItemMemberAccess(currentUser, itemId);
    const recipient = await findShareRecipient(this.db, body.userId);
    if (!isValidShareRecipient(recipient, item, currentUser.id)) {
      throw new ProblemError('invalid_recipient');
    }
    await insertItemShare(this.db, {
      organizationId: item.organizationId,
      itemId: item.id,
      userId: body.userId,
      sharedBy: currentUser.id,
    });
  }

  @Get()
  @ApiOperation({
    operationId: 'listItemShares',
    summary: 'List the colleagues an item is shared with',
  })
  @ApiParam({ name: 'itemId', type: String, format: 'uuid' })
  @ApiOkResponse({ type: ItemSharesResponse })
  async listItemShares(
    @CurrentUserParam() currentUser: CurrentUser,
    @Param('itemId', ItemIdPipe) itemId: string,
  ): Promise<ItemSharesBody> {
    await this.requireItemMemberAccess(currentUser, itemId);
    const rows = await listItemShares(this.db, itemId);
    return {
      shares: rows.map((row) => ({
        userId: row.userId,
        name: row.name,
        sharedBy: { name: row.sharedByName },
        sharedAt: row.createdAt.toISOString(),
      })),
    };
  }

  // SHARE-R4: an unknown item, and an item whose meeting the user is not a
  // member of, answer the same 404.
  private async requireItemMemberAccess(
    currentUser: CurrentUser,
    itemId: string,
  ): Promise<ItemForShare> {
    const item = await findItemForShare(this.db, itemId);
    if (item === null) {
      throw new ProblemError('not_found');
    }
    await requireMeetingMemberAccess(this.db, currentUser, item.meetingId);
    return item;
  }
}
