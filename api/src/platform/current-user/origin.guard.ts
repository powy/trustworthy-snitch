import {
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { ProblemError } from '../../core/problem-details/problem-details.js';
import { AUTH_CONFIG, type AuthConfig } from './auth-config.js';
import { isRefusedOrigin } from './origin.js';

// AUTH-R7: registered before the current-user guard, so a request from
// another origin gets 403 before 401, public routes included.
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(@Inject(AUTH_CONFIG) private readonly config: AuthConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (
      isRefusedOrigin(
        request.method,
        request.headers.origin,
        this.config.webOrigin,
      )
    ) {
      throw new ProblemError('invalid_origin');
    }
    return true;
  }
}
