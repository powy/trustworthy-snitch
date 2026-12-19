// Returns the current user the guard stored on the request. A stub: it
// decorates nothing until the coder writes it.
export function CurrentUserParam(): ParameterDecorator {
  return () => undefined;
}
