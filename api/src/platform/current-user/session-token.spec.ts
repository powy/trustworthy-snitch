import { createHash } from 'node:crypto';
import {
  SESSION_COOKIE_NAME,
  SESSION_LIFETIME_MS,
  SESSION_TOKEN_BYTES,
  encodeSessionToken,
  isSessionExpired,
  parseSessionToken,
  sessionCookieOptions,
  sessionExpiresAt,
  sessionTokenHashOf,
} from './session-token.js';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function tokenOfByte(value: number): Buffer {
  return Buffer.alloc(SESSION_TOKEN_BYTES, value);
}

describe('session token rules', () => {
  it('AUTH-R4: the cookie is named snitch_session, holds 32 bytes and lasts 30 days', () => {
    expect(SESSION_COOKIE_NAME).toBe('snitch_session');
    expect(SESSION_TOKEN_BYTES).toBe(32);
    expect(SESSION_LIFETIME_MS).toBe(THIRTY_DAYS_MS);
  });

  it('AUTH-R4: encodeSessionToken writes base64url without padding and parseSessionToken reads it back', () => {
    const token = Buffer.from(
      Array.from({ length: 32 }, (_, index) => (index * 37 + 250) % 256),
    );

    const encoded = encodeSessionToken(token);

    expect(encoded).toHaveLength(43);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(encoded).toBe(token.toString('base64url'));
    expect(parseSessionToken(encoded)?.equals(token)).toBe(true);
  });

  it('AUTH-R4, AUTH-R6: parseSessionToken accepts the 43 characters of 32 bytes and nothing else', () => {
    const valid = encodeSessionToken(tokenOfByte(7));

    expect(parseSessionToken(valid)).not.toBeNull();

    const refused: unknown[] = [
      undefined,
      null,
      42,
      ['a'.repeat(43)],
      { value: valid },
      '',
      valid.slice(0, 42),
      `${valid}A`,
      `${valid}=`,
      valid.slice(0, 42) + '+',
      valid.slice(0, 42) + '/',
      valid.slice(0, 42) + ' ',
      ` ${valid.slice(1)}`,
      `${valid}\n`,
      // 44 characters of 33 bytes, 42 characters of 31 bytes.
      Buffer.alloc(33, 1).toString('base64url'),
      Buffer.alloc(31, 1).toString('base64url'),
    ];
    for (const cookieValue of refused) {
      expect(parseSessionToken(cookieValue), String(cookieValue)).toBeNull();
    }
  });

  it('AUTH-R4: sessionTokenHashOf is the SHA-256 of the raw bytes', () => {
    const token = tokenOfByte(9);

    const tokenHash = sessionTokenHashOf(token);

    expect(tokenHash).toHaveLength(32);
    expect(tokenHash.equals(createHash('sha256').update(token).digest())).toBe(
      true,
    );
    expect(sessionTokenHashOf(token).equals(tokenHash)).toBe(true);
    expect(sessionTokenHashOf(tokenOfByte(10)).equals(tokenHash)).toBe(false);
    expect(tokenHash.equals(token)).toBe(false);
  });

  it('AUTH-R4: sessionExpiresAt is thirty days after the given time and leaves it unchanged', () => {
    const now = new Date('2026-12-20T10:00:00.000Z');

    const expiresAt = sessionExpiresAt(now);

    expect(expiresAt.toISOString()).toBe('2027-01-19T10:00:00.000Z');
    expect(expiresAt.getTime() - now.getTime()).toBe(THIRTY_DAYS_MS);
    expect(now.toISOString()).toBe('2026-12-20T10:00:00.000Z');
  });

  it('AUTH-R6: isSessionExpired is true from the expiry instant on', () => {
    const expiresAt = new Date('2026-12-20T10:00:00.000Z');

    expect(
      isSessionExpired(expiresAt, new Date('2026-12-20T09:59:59.999Z')),
    ).toBe(false);
    expect(
      isSessionExpired(expiresAt, new Date('2026-12-20T10:00:00.000Z')),
    ).toBe(true);
    expect(
      isSessionExpired(expiresAt, new Date('2026-12-20T10:00:00.001Z')),
    ).toBe(true);
    expect(
      isSessionExpired(expiresAt, new Date('2027-06-01T00:00:00.000Z')),
    ).toBe(true);
  });

  it('AUTH-R4: sessionCookieOptions are HttpOnly, SameSite=Lax, path /, thirty days, and Secure only for an https origin', () => {
    expect(sessionCookieOptions('http://localhost:5173')).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/',
      maxAge: THIRTY_DAYS_MS,
    });
    expect(sessionCookieOptions('https://snitch.example')).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
      maxAge: THIRTY_DAYS_MS,
    });
    expect(sessionCookieOptions('https://snitch.example:8443').secure).toBe(
      true,
    );
    expect(sessionCookieOptions('http://snitch.example').secure).toBe(false);
  });
});
