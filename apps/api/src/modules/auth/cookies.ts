import type { CookieOptions, Response } from 'express';

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';
// The browser sends the refresh token only to the auth endpoints.
const REFRESH_PATH = '/api/v1/auth';

const accessOptions = (isProduction: boolean): CookieOptions => ({
  httpOnly: true,
  secure: isProduction,
  sameSite: 'lax',
  path: '/',
});

// Always Secure: browsers treat http://localhost as a secure context, so dev still works.
const refreshOptions: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: REFRESH_PATH,
};

export function setAuthCookies(
  res: Response,
  tokens: { access: string; refresh: string; refreshExpiresAt: Date },
  isProduction: boolean,
) {
  // The JWT inside expires after 15 minutes, but the cookie lives as long as the session, so the
  // web app can tell an expired session (refresh it) from no session (sign in).
  res.cookie(ACCESS_COOKIE, tokens.access, {
    ...accessOptions(isProduction),
    expires: tokens.refreshExpiresAt,
  });
  res.cookie(REFRESH_COOKIE, tokens.refresh, {
    ...refreshOptions,
    expires: tokens.refreshExpiresAt,
  });
}

export function clearAuthCookies(res: Response, isProduction: boolean) {
  res.clearCookie(ACCESS_COOKIE, accessOptions(isProduction));
  res.clearCookie(REFRESH_COOKIE, refreshOptions);
}

/** Only the access cookie: impersonation leaves the super admin's own refresh cookie in place. */
export function setAccessCookie(res: Response, access: string, isProduction: boolean) {
  res.cookie(ACCESS_COOKIE, access, accessOptions(isProduction));
}
