import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty } from '@nestjs/swagger';
import { DATABASE } from '../../core/database/database.module.js';
import type { Database } from '../../core/database/database.js';
import { PublicRoute } from '../current-user/public-route.decorator.js';
import { listSelectableUsers } from './users.repository.js';

class SelectableUserResponse {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  title!: string | null;

  @ApiProperty({ enum: ['admin', 'member'] })
  role!: 'admin' | 'member';

  @ApiProperty()
  organizationName!: string;
}

class UsersResponse {
  @ApiProperty({ type: [SelectableUserResponse] })
  users!: SelectableUserResponse[];
}

@Controller('users')
export class UsersController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @PublicRoute()
  @Get()
  @ApiOperation({
    operationId: 'listUsers',
    summary: 'The users one can choose from',
  })
  @ApiOkResponse({ type: UsersResponse })
  async listUsers(): Promise<UsersResponse> {
    return { users: [...(await listSelectableUsers(this.db))] };
  }
}
