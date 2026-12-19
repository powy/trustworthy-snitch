import { SetMetadata } from '@nestjs/common';

export const PUBLIC_ROUTE_KEY = 'snitch:public-route';

// Marks a route (or a controller) the guard lets through without a current
// user. Every other route needs one (BASE-R12).
export function PublicRoute(): MethodDecorator & ClassDecorator {
  return SetMetadata(PUBLIC_ROUTE_KEY, true);
}
