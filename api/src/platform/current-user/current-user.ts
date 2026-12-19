import { z } from 'zod';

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

const userIdSchema = z.uuid();

// The value when it is a UUID string, null for anything else (BASE-R12).
export function parseUserIdCookie(cookieValue: unknown): string | null {
  const parsed = userIdSchema.safeParse(cookieValue);
  return parsed.success ? parsed.data : null;
}

// Secure only when the request came over HTTPS (BASE-R9). The same options
// clear the cookie.
export function userCookieOptions(isSecureRequest: boolean): UserCookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest,
    path: '/',
  };
}
