import type { CookieOptions, Response } from 'express';
import { ACCESS_TTL_SECONDS } from './token.service.js';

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
  res.cookie(ACCESS_COOKIE, tokens.access, {
    ...accessOptions(isProduction),
    maxAge: ACCESS_TTL_SECONDS * 1000,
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
