import type { RequestHandler } from 'express';
import { ACCESS_COOKIE } from '../modules/auth/cookies.js';
import type { TokenService } from '../modules/auth/token.service.js';
import { AppError } from '../utils/AppError.js';

/**
 * Verifies the access cookie and sets req.user. A user who must still turn on two-factor sign-in
 * is refused everywhere except routes built with `allowTwoFactorSetup` (the 2FA setup routes).
 */
export function authenticate(
  tokens: Pick<TokenService, 'verifyAccess'>,
  { allowTwoFactorSetup = false } = {},
): RequestHandler {
  return (req, _res, next) => {
    const token = (req.cookies as Record<string, unknown>)[ACCESS_COOKIE];
    if (typeof token !== 'string' || !token) {
      throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
    }
    const claims = tokens.verifyAccess(token);
    if (claims.tfr && !allowTwoFactorSetup) {
      throw new AppError(
        'TWO_FACTOR_SETUP_REQUIRED',
        403,
        'Turn on two-factor sign-in to continue.',
      );
    }
    req.user = { id: claims.sub, role: claims.role, institutionId: claims.iid };
    next();
  };
}
