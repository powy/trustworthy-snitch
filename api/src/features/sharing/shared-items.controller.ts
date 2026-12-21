import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { Database } from '../../core/database/database.js';
import { DATABASE } from '../../core/database/database.module.js';
import { CurrentUserParam } from '../../platform/current-user/current-user.decorator.js';
import type { CurrentUser } from '../../platform/current-user/current-user.js';
import { grantedMeetingAccessOf } from '../../platform/meeting-access/meeting-access.js';
import { findMeetingAccessFactsOfMeetings } from '../../platform/meeting-access/meeting-access.repository.js';
import { SharedItemsResponse } from './share-openapi.js';
import { sharedItemOf, type SharedItem } from './shared-item.js';
import { listSharedItemRows } from './sharing.repository.js';

@Controller('shared-items')
export class SharedItemsController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get()
  @ApiOperation({
    operationId: 'listSharedItems',
    summary: 'List the items shared with the current user',
  })
  @ApiOkResponse({ type: SharedItemsResponse })
  async listSharedItems(
    @CurrentUserParam() currentUser: CurrentUser,
  ): Promise<{ items: SharedItem[] }> {
    const rows = await listSharedItemRows(this.db, {
      id: currentUser.id,
      organizationId: currentUser.organization.id,
    });
    // SHARE-R7: the meeting id goes out only where the one access function
    // grants the user an access.
    const accessFacts = await findMeetingAccessFactsOfMeetings(this.db, [
      ...new Set(rows.map((row) => row.meetingId)),
    ]);
    return {
      items: rows.map((row) =>
        sharedItemOf(
          row,
          grantedMeetingAccessOf(
            currentUser,
            accessFacts.get(row.meetingId) ?? null,
          ),
        ),
      ),
    };
  }
}
