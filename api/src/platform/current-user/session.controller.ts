import { Body, Controller, Delete, Get, HttpCode, Post } from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
} from '@nestjs/swagger';

class CreateSessionBody {
  @ApiProperty({ type: String, format: 'uuid' })
  userId!: string;
}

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
  @Post()
  @HttpCode(204)
  @ApiOperation({
    operationId: 'createSession',
    summary: 'Choose the current user',
  })
  @ApiNoContentResponse()
  createSession(@Body() _body: CreateSessionBody): Promise<void> {
    throw new Error('not implemented');
  }

  @Get()
  @ApiOperation({
    operationId: 'getSession',
    summary: 'The current user',
  })
  @ApiOkResponse({ type: SessionResponse })
  getSession(): Promise<SessionResponse> {
    throw new Error('not implemented');
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteSession',
    summary: 'End the session',
  })
  @ApiNoContentResponse()
  deleteSession(): Promise<void> {
    throw new Error('not implemented');
  }
}
