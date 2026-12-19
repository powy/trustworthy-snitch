export const USER_COOKIE_NAME = 'snitch_user';

export type CurrentUser = Readonly<{
  id: string;
  name: string;
  title: string | null;
  role: 'admin' | 'member';
  organization: Readonly<{ id: string; name: string; language: 'fr' }>;
}>;

export type UserCookieOptions = Readonly<{
  httpOnly: true;
  sameSite: 'lax';
  secure: boolean;
  path: '/';
}>;

// The value when it is a UUID string, null for anything else.
export function parseUserIdCookie(_cookieValue: unknown): string | null {
  throw new Error('not implemented');
}

// Secure only when the request came over HTTPS.
export function userCookieOptions(
  _isSecureRequest: boolean,
): UserCookieOptions {
  throw new Error('not implemented');
}
