// AUTH-R7: unsafe is every method except GET, HEAD and OPTIONS, whatever the
// case. A request is refused when its method is unsafe, its Origin header is
// present (even 'null' or an empty text) and differs from webOrigin. An absent
// header is allowed.
export function isRefusedOrigin(
  _method: string,
  _originHeader: string | undefined,
  _webOrigin: string,
): boolean {
  throw new Error('not implemented');
}
