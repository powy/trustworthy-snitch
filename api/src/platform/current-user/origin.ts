const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);

// AUTH-R7: unsafe is every method except GET, HEAD and OPTIONS, whatever the
// case. A request is refused when its method is unsafe, its Origin header is
// present (even 'null' or an empty text) and differs from webOrigin. An absent
// header is allowed.
export function isRefusedOrigin(
  method: string,
  originHeader: string | undefined,
  webOrigin: string,
): boolean {
  const isUnsafeMethod = !SAFE_METHODS.has(method.toUpperCase());
  return (
    isUnsafeMethod && originHeader !== undefined && originHeader !== webOrigin
  );
}
