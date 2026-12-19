import type { CanActivate } from '@nestjs/common';
import type { CurrentUser } from './current-user.js';

declare global {
  namespace Express {
    interface Request {
      currentUser?: CurrentUser;
    }
  }
}

// The one guard: deny by default, registered globally by the coder.
export class CurrentUserGuard implements CanActivate {
  canActivate(): Promise<boolean> {
    throw new Error('not implemented');
  }
}
