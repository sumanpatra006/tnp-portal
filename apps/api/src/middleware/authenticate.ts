import type { Request, RequestHandler } from 'express';
import { ACCESS_COOKIE } from '../modules/auth/cookies.js';
import type { TokenService } from '../modules/auth/token.service.js';
import { AppError } from '../utils/AppError.js';

export type AuthenticateOptions = {
  /** The 2FA setup routes: reachable before 2FA is turned on. */
  allowTwoFactorSetup?: boolean;
  /** False for routes a super admin acting as the user may not use (2FA, sessions). */
  allowImpersonation?: boolean;
  /** Records each request made while a super admin acts as the user. */
  onImpersonated?: (req: Request) => Promise<void>;
};

/**
 * Verifies the access cookie and sets req.user. A user who must still turn on two-factor sign-in
 * is refused everywhere except routes built with `allowTwoFactorSetup` (the 2FA setup routes).
 */
export function authenticate(
  tokens: Pick<TokenService, 'verifyAccess'>,
  {
    allowTwoFactorSetup = false,
    allowImpersonation = true,
    onImpersonated,
  }: AuthenticateOptions = {},
): RequestHandler {
  return async (req, _res, next) => {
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
    req.user = { id: claims.sub, role: claims.role, institutionId: claims.iid, imp: claims.imp };
    if (claims.imp) {
      await onImpersonated?.(req);
      if (!allowImpersonation) {
        throw new AppError(
          'IMPERSONATION_FORBIDDEN',
          403,
          'This cannot be done while acting as another user.',
        );
      }
    }
    next();
  };
}
