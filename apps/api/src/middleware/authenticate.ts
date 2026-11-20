import type { RequestHandler } from 'express';
import { ACCESS_COOKIE } from '../modules/auth/cookies.js';
import type { TokenService } from '../modules/auth/token.service.js';
import { AppError } from '../utils/AppError.js';

export function authenticate(tokens: Pick<TokenService, 'verifyAccess'>): RequestHandler {
  return (req, _res, next) => {
    const token = (req.cookies as Record<string, unknown>)[ACCESS_COOKIE];
    if (typeof token !== 'string' || !token) {
      throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
    }
    const claims = tokens.verifyAccess(token);
    req.user = { id: claims.sub, role: claims.role, institutionId: claims.iid };
    next();
  };
}
