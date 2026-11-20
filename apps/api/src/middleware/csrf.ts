import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError.js';

export const CSRF_COOKIE = 'csrf_token';
export const CSRF_HEADER = 'X-CSRF-Token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const same = (a: string, b: string) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Double-submit check on every mutating request: the X-CSRF-Token header must equal the
 * csrf_token cookie. No route is exempt; the web app fetches a token from GET /auth/csrf before
 * its first mutation, login and refresh included.
 */
export const csrfProtection: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();
  const cookie = (req.cookies as Record<string, unknown>)[CSRF_COOKIE];
  const header = req.get(CSRF_HEADER);
  if (typeof cookie !== 'string' || !cookie || !header || !same(cookie, header)) {
    throw new AppError(
      'CSRF_TOKEN_INVALID',
      403,
      'The request could not be verified. Reload the page.',
    );
  }
  next();
};

/** GET /api/v1/auth/csrf: a fresh token in a cookie the web app can read. */
export function issueCsrfToken(isProduction: boolean): RequestHandler {
  return (_req, res) => {
    const csrfToken = randomBytes(32).toString('base64url');
    res.cookie(CSRF_COOKIE, csrfToken, {
      httpOnly: false,
      secure: isProduction,
      sameSite: 'lax',
      path: '/',
    });
    res.json({ csrfToken });
  };
}
