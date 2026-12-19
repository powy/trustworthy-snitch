import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBody,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { DATABASE } from '../../core/database/database.module.js';
import type { Database } from '../../core/database/database.js';
import { ProblemError } from '../../core/problem-details/problem-details.js';
import { ZodValidationPipe } from '../../core/validation/zod-validation.pipe.js';
import { CurrentUserParam } from './current-user.decorator.js';
import {
  USER_COOKIE_NAME,
  userCookieOptions,
  type CurrentUser,
} from './current-user.js';
import { findCurrentUser } from './current-user.repository.js';
import { PublicRoute } from './public-route.decorator.js';

const createSessionSchema = z.object({ userId: z.uuid() });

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
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @PublicRoute()
  @Post()
  @HttpCode(204)
  @ApiOperation({
    operationId: 'createSession',
    summary: 'Choose the current user',
  })
  @ApiBody({ type: CreateSessionBody })
  @ApiNoContentResponse()
  async createSession(
    @Body(new ZodValidationPipe(createSessionSchema))
    body: z.infer<typeof createSessionSchema>,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const user = await findCurrentUser(this.db, body.userId);
    if (user === null) {
      throw new ProblemError('user_not_found');
    }
    response.cookie(
      USER_COOKIE_NAME,
      user.id,
      userCookieOptions(request.secure),
    );
  }

  @Get()
  @ApiOperation({
    operationId: 'getSession',
    summary: 'The current user',
  })
  @ApiOkResponse({ type: SessionResponse })
  getSession(@CurrentUserParam() user: CurrentUser): SessionResponse {
    return { user };
  }

  // Idempotent: ending a session that does not exist is not an error.
  @PublicRoute()
  @Delete()
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteSession',
    summary: 'End the session',
  })
  @ApiNoContentResponse()
  deleteSession(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): void {
    response.clearCookie(USER_COOKIE_NAME, userCookieOptions(request.secure));
  }
}
