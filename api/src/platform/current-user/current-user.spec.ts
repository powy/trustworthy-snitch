import { parseUserIdCookie, userCookieOptions } from './current-user.js';

const A_UUID = '0190a1b2-c3d4-7e5f-8a6b-7c8d9e0f1a2b';

describe('parseUserIdCookie', () => {
  it('BASE-R12: parseUserIdCookie accepts a UUID and refuses anything else', () => {
    expect(parseUserIdCookie(A_UUID)).toBe(A_UUID);

    expect(parseUserIdCookie(undefined)).toBeNull();
    expect(parseUserIdCookie('')).toBeNull();
    expect(parseUserIdCookie('not-a-uuid')).toBeNull();
    expect(parseUserIdCookie(42)).toBeNull();
    expect(parseUserIdCookie([A_UUID])).toBeNull();
    expect(parseUserIdCookie(` ${A_UUID}`)).toBeNull();
  });
});

describe('userCookieOptions', () => {
  it('BASE-R9: userCookieOptions are HttpOnly, SameSite=Lax, path / and Secure only on a secure request', () => {
    expect(userCookieOptions(false)).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: false,
    });
    expect(userCookieOptions(true)).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: true,
    });
  });
});
