import { isRefusedOrigin } from './origin.js';

const WEB_ORIGIN = 'http://localhost:5173';
const OTHER_ORIGIN = 'http://evil.example';

describe('isRefusedOrigin', () => {
  it('AUTH-R7: an unsafe method with another origin is refused, whatever the case of the method', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'post', 'Delete']) {
      expect(isRefusedOrigin(method, OTHER_ORIGIN, WEB_ORIGIN), method).toBe(
        true,
      );
    }
  });

  it('AUTH-R7: an unsafe method from the application origin or with no Origin header is allowed', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(isRefusedOrigin(method, WEB_ORIGIN, WEB_ORIGIN), method).toBe(
        false,
      );
      expect(isRefusedOrigin(method, undefined, WEB_ORIGIN), method).toBe(
        false,
      );
    }
  });

  it('AUTH-R7: GET, HEAD and OPTIONS are allowed from any origin', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS', 'get', 'Options']) {
      expect(isRefusedOrigin(method, OTHER_ORIGIN, WEB_ORIGIN), method).toBe(
        false,
      );
      expect(isRefusedOrigin(method, 'null', WEB_ORIGIN), method).toBe(false);
    }
  });

  it('AUTH-R7: an Origin header of null or empty text is refused on an unsafe method', () => {
    expect(isRefusedOrigin('POST', 'null', WEB_ORIGIN)).toBe(true);
    expect(isRefusedOrigin('POST', '', WEB_ORIGIN)).toBe(true);
  });

  it('AUTH-R7: only the exact origin matches: another scheme, host or port is refused', () => {
    for (const origin of [
      'https://localhost:5173',
      'http://localhost:5174',
      'http://localhost',
      'http://localhost:5173.evil.example',
      'http://localhost:5173/',
    ]) {
      expect(isRefusedOrigin('POST', origin, WEB_ORIGIN), origin).toBe(true);
    }
  });
});
