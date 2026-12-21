import { SetMetadata } from '@nestjs/common';

export const PUBLIC_ROUTE_KEY = 'snitch:public-route';

// Marks a route the guard lets through without a current user. Every other
// route needs one (BASE-R12). Put it on the method, not on the controller: a
// method added to a marked controller would be public without anyone
// choosing it.
export function PublicRoute(): MethodDecorator & ClassDecorator {
  return SetMetadata(PUBLIC_ROUTE_KEY, true);
}
