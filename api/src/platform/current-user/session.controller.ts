import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty } from '@nestjs/swagger';
import { CurrentUserParam } from './current-user.decorator.js';
import type { CurrentUser } from './current-user.js';

class SessionOrganizationResponse {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: ['fr'] })
  language!: 'fr';
}

class SessionUserResponse {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  title!: string | null;

  @ApiProperty({ enum: ['admin', 'member'] })
  role!: 'admin' | 'member';

  @ApiProperty({ type: SessionOrganizationResponse })
  organization!: SessionOrganizationResponse;
}

class SessionResponse {
  @ApiProperty({ type: SessionUserResponse })
  user!: SessionUserResponse;
}

@Controller('session')
export class SessionController {
  @Get()
  @ApiOperation({
    operationId: 'getSession',
    summary: 'The current user',
  })
  @ApiOkResponse({ type: SessionResponse })
  getSession(@CurrentUserParam() user: CurrentUser): SessionResponse {
    return { user };
  }
}
