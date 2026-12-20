export const SESSION_COOKIE_NAME = 'snitch_session';
export const SESSION_TOKEN_BYTES = 32;
export const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

export type SessionCookieOptions = Readonly<{
  httpOnly: true;
  sameSite: 'lax';
  secure: boolean;
  path: '/';
  maxAge: number;
}>;

// The token bytes when the cookie is exactly the base64url text (no padding,
// 43 characters) of 32 bytes; null for anything else (AUTH-R4, AUTH-R6).
export function parseSessionToken(_cookieValue: unknown): Buffer | null {
  throw new Error('not implemented');
}

// base64url, no padding.
export function encodeSessionToken(_token: Uint8Array): string {
  throw new Error('not implemented');
}

// The SHA-256 of the raw token bytes: the only form that is stored (AUTH-R4).
export function sessionTokenHashOf(_token: Uint8Array): Buffer {
  throw new Error('not implemented');
}

// now + SESSION_LIFETIME_MS.
export function sessionExpiresAt(_now: Date): Date {
  throw new Error('not implemented');
}

// True when now >= expiresAt (AUTH-R6).
export function isSessionExpired(_expiresAt: Date, _now: Date): boolean {
  throw new Error('not implemented');
}

// Secure when the application's own origin is https; maxAge in milliseconds,
// as express takes it (AUTH-R4).
export function sessionCookieOptions(_webOrigin: string): SessionCookieOptions {
  throw new Error('not implemented');
}
