import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { Database } from '../../core/database/database.js';
import { DATABASE } from '../../core/database/database.module.js';
import { CurrentUserParam } from '../../platform/current-user/current-user.decorator.js';
import type { CurrentUser } from '../../platform/current-user/current-user.js';
import { grantedMeetingAccessOf } from '../../platform/meeting-access/meeting-access.js';
import { findMeetingAccessFactsOfMeetings } from '../../platform/meeting-access/meeting-access.repository.js';
import { myActionsOf } from './my-actions.js';
import { MyActionsResponse } from './share-openapi.js';
import type { SharedItem } from './shared-item.js';
import { listMyActionRows } from './sharing.repository.js';

@Controller('my-actions')
export class MyActionsController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get()
  @ApiOperation({
    operationId: 'listMyActions',
    summary: 'List the open actions of the current user',
  })
  @ApiOkResponse({ type: MyActionsResponse })
  async listMyActions(
    @CurrentUserParam() currentUser: CurrentUser,
  ): Promise<{ actions: SharedItem[] }> {
    const rows = await listMyActionRows(this.db, {
      id: currentUser.id,
      organizationId: currentUser.organization.id,
    });
    const accessFacts = await findMeetingAccessFactsOfMeetings(this.db, [
      ...new Set(rows.map((row) => row.meetingId)),
    ]);
    return {
      actions: myActionsOf(
        rows.map((row) => ({
          row,
          grantedAccess: grantedMeetingAccessOf(
            currentUser,
            accessFacts.get(row.meetingId) ?? null,
          ),
        })),
      ),
    };
  }
}
