import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBody,
  ApiNoContentResponse,
  ApiOperation,
  ApiProperty,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { verify } from '@node-rs/argon2';
import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { DATABASE } from '../../core/database/database.module.js';
import type { Database } from '../../core/database/database.js';
import { ProblemError } from '../../core/problem-details/problem-details.js';
import { ZodValidationPipe } from '../../core/validation/zod-validation.pipe.js';
import { AUTH_CONFIG, type AuthConfig } from './auth-config.js';
import { findUserCredentialsByEmail } from './current-user.repository.js';
import { PublicRoute } from './public-route.decorator.js';
import {
  SESSION_COOKIE_NAME,
  SESSION_TOKEN_BYTES,
  encodeSessionToken,
  parseSessionToken,
  sessionCookieOptions,
  sessionExpiresAt,
  sessionTokenHashOf,
} from './session-token.js';
import {
  deleteSessionByTokenHash,
  insertSession,
} from './sessions.repository.js';

const MAX_EMAIL_LENGTH = 320;
const MAX_PASSWORD_LENGTH = 1024;

// Emails are stored in lower case.
const signInSchema = z.object({
  email: z.string().trim().toLowerCase().min(1).max(MAX_EMAIL_LENGTH),
  password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
});

// A valid argon2id hash of a password nobody knows: an unknown email costs a
// verification like a known one, so the answer time does not tell them apart
// (AUTH-R3).
const UNKNOWN_USER_PASSWORD_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$h1kUCn7LBGFhFQMXtBWd5Q$nUSo83LP3Gg6Rs2V7MVL4iqLhTzEPebpgO11mbpVnIo';

class SignInBody {
  @ApiProperty({ maxLength: MAX_EMAIL_LENGTH })
  email!: string;

  @ApiProperty({ maxLength: MAX_PASSWORD_LENGTH })
  password!: string;
}

@PublicRoute()
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  @Post('sign-in')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'signIn',
    summary: 'Sign in with an email and a password',
  })
  @ApiBody({ type: SignInBody })
  @ApiNoContentResponse({ description: 'The session cookie is set.' })
  @ApiUnauthorizedResponse({ description: 'invalid_credentials' })
  async signIn(
    @Body(new ZodValidationPipe(signInSchema))
    body: z.infer<typeof signInSchema>,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const credentials = await findUserCredentialsByEmail(this.db, body.email);
    const storedHash = credentials?.passwordHash ?? null;
    const passwordMatches = await verify(
      storedHash ?? UNKNOWN_USER_PASSWORD_HASH,
      body.password,
    );
    if (credentials === null || storedHash === null || !passwordMatches) {
      throw new ProblemError('invalid_credentials');
    }
    const token = randomBytes(SESSION_TOKEN_BYTES);
    await insertSession(this.db, {
      userId: credentials.id,
      tokenHash: sessionTokenHashOf(token),
      expiresAt: sessionExpiresAt(new Date()),
    });
    response.cookie(
      SESSION_COOKIE_NAME,
      encodeSessionToken(token),
      sessionCookieOptions(this.config.webOrigin),
    );
  }

  // Idempotent: ending a session that does not exist is not an error.
  @Post('sign-out')
  @HttpCode(204)
  @ApiOperation({ operationId: 'signOut', summary: 'End the session' })
  @ApiNoContentResponse()
  async signOut(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const cookieValue: unknown = request.cookies?.[SESSION_COOKIE_NAME];
    const token = parseSessionToken(cookieValue);
    if (token !== null) {
      await deleteSessionByTokenHash(this.db, sessionTokenHashOf(token));
    }
    const { maxAge: _maxAge, ...clearingOptions } = sessionCookieOptions(
      this.config.webOrigin,
    );
    response.clearCookie(SESSION_COOKIE_NAME, clearingOptions);
  }
}
