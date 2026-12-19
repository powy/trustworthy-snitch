import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { CurrentUser } from './current-user.js';

function readCurrentUser(
  _data: unknown,
  context: ExecutionContext,
): CurrentUser {
  const { currentUser } = context.switchToHttp().getRequest<Request>();
  if (currentUser === undefined) {
    // The global guard always sets it on a route that is not public.
    throw new Error('no current user on a guarded route');
  }
  return currentUser;
}

// The current user the guard stored on the request. Only for routes that are
// not marked PublicRoute.
export function CurrentUserParam(): ParameterDecorator {
  return createParamDecorator(readCurrentUser)();
}
