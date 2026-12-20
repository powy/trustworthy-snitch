import { createHash } from 'node:crypto';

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
export function parseSessionToken(cookieValue: unknown): Buffer | null {
  if (typeof cookieValue !== 'string') {
    return null;
  }
  const token = Buffer.from(cookieValue, 'base64url');
  // Decoding ignores bad characters and unused bits: only the exact text of
  // 32 bytes is accepted, so one token has one cookie value.
  const isExactToken =
    token.length === SESSION_TOKEN_BYTES &&
    token.toString('base64url') === cookieValue;
  return isExactToken ? token : null;
}

// base64url, no padding.
export function encodeSessionToken(token: Uint8Array): string {
  return Buffer.from(token).toString('base64url');
}

// The SHA-256 of the raw token bytes: the only form that is stored (AUTH-R4).
export function sessionTokenHashOf(token: Uint8Array): Buffer {
  return createHash('sha256').update(token).digest();
}

// now + SESSION_LIFETIME_MS.
export function sessionExpiresAt(now: Date): Date {
  return new Date(now.getTime() + SESSION_LIFETIME_MS);
}

// True when now >= expiresAt (AUTH-R6).
export function isSessionExpired(expiresAt: Date, now: Date): boolean {
  return now.getTime() >= expiresAt.getTime();
}

// Secure when the application's own origin is https; maxAge in milliseconds,
// as express takes it (AUTH-R4).
export function sessionCookieOptions(webOrigin: string): SessionCookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: new URL(webOrigin).protocol === 'https:',
    path: '/',
    maxAge: SESSION_LIFETIME_MS,
  };
}
