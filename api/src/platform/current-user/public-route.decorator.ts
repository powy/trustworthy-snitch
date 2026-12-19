// Marks a route the guard lets through without a current user.
export function PublicRoute(): MethodDecorator & ClassDecorator {
  throw new Error('not implemented');
}
