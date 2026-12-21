import type { Config } from '../../core/config/config.js';

// The settings the sign-in routes need (the cookie's Secure flag follows
// WEB_ORIGIN), provided by CurrentUserModule.forRoot.
export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

export type AuthConfig = Pick<Config, 'webOrigin'>;
