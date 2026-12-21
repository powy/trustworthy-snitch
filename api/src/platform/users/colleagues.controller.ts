import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty } from '@nestjs/swagger';
import { DATABASE } from '../../core/database/database.module.js';
import type { Database } from '../../core/database/database.js';
import { CurrentUserParam } from '../current-user/current-user.decorator.js';
import type { CurrentUser } from '../current-user/current-user.js';
import { listColleagues } from './users.repository.js';

class ColleagueResponse {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  title!: string | null;
}

class ColleaguesResponse {
  @ApiProperty({ type: [ColleagueResponse] })
  users!: ColleagueResponse[];
}

@Controller('colleagues')
export class ColleaguesController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get()
  @ApiOperation({
    operationId: 'listColleagues',
    summary: "The users of the current user's organization",
  })
  @ApiOkResponse({ type: ColleaguesResponse })
  async listColleagues(
    @CurrentUserParam() currentUser: CurrentUser,
  ): Promise<ColleaguesResponse> {
    return {
      users: [...(await listColleagues(this.db, currentUser.organization.id))],
    };
  }
}
