import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty } from '@nestjs/swagger';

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
  @Get()
  @ApiOperation({
    operationId: 'listUsers',
    summary: 'The users one can choose from',
  })
  @ApiOkResponse({ type: UsersResponse })
  listUsers(): Promise<UsersResponse> {
    throw new Error('not implemented');
  }
}
