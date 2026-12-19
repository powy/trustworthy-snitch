import {
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ProblemError } from '../../core/problem-details/problem-details.js';
import { DATABASE } from '../../core/database/database.module.js';
import type { Database } from '../../core/database/database.js';
import { USER_COOKIE_NAME, parseUserIdCookie } from './current-user.js';
import type { CurrentUser } from './current-user.js';
import { findCurrentUser } from './current-user.repository.js';
import { PUBLIC_ROUTE_KEY } from './public-route.decorator.js';

declare global {
  namespace Express {
    interface Request {
      currentUser?: CurrentUser;
    }
  }
}

// The one guard, registered globally: deny by default. Identity comes from the
// snitch_user cookie only, never from a body, a parameter or another header
// (BASE-R10, R12).
@Injectable()
export class CurrentUserGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublicRoute = this.reflector.getAllAndOverride<boolean | undefined>(
      PUBLIC_ROUTE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublicRoute === true) {
      return true;
    }
    const request = context.switchToHttp().getRequest<Request>();
    const cookieValue: unknown = request.cookies?.[USER_COOKIE_NAME];
    const userId = parseUserIdCookie(cookieValue);
    const user =
      userId === null ? null : await findCurrentUser(this.db, userId);
    if (user === null) {
      throw new ProblemError('no_current_user');
    }
    request.currentUser = user;
    return true;
  }
}
