import type { Feature } from '@tnp/shared';
import type { RequestHandler } from 'express';
import { ACCESS_COOKIE } from '../auth/cookies.js';
import type { TokenService } from '../auth/token.service.js';
import { AppError } from '../../utils/AppError.js';
import type { BillingService } from './billing.service.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Signing in and out, 2FA, paying and the public endpoints keep working when read-only. */
const ALWAYS_OPEN = /^\/(auth|billing|webhooks|public|platform)(\/|$)/;

/**
 * Mounted before every module router, so each tenant route is covered without opting in: a
 * signed-in user of a read-only institution gets SUBSCRIPTION_READ_ONLY for any change. Requests
 * without a valid session pass through; their own route's `authenticate` refuses them.
 */
export function readOnlyGuard(
  tokens: Pick<TokenService, 'verifyAccess'>,
  billing: Pick<BillingService, 'isReadOnly'>,
): RequestHandler {
  return async (req, _res, next) => {
    if (SAFE_METHODS.has(req.method) || ALWAYS_OPEN.test(req.path)) return next();
    const token = (req.cookies as Record<string, unknown>)[ACCESS_COOKIE];
    if (typeof token !== 'string' || !token) return next();
    let institutionId: string | null;
    try {
      institutionId = tokens.verifyAccess(token).iid;
    } catch {
      return next();
    }
    if (institutionId && (await billing.isReadOnly(institutionId))) {
      throw new AppError(
        'SUBSCRIPTION_READ_ONLY',
        402,
        'Your college’s plan is read-only. Renew it to make changes.',
      );
    }
    next();
  };
}

/** After `authenticate`: allows the request only when the institution's plan includes `feature`. */
export const requireEntitlement =
  (billing: Pick<BillingService, 'can'>) =>
  (feature: Feature): RequestHandler =>
  async (req, _res, next) => {
    const institutionId = req.user?.institutionId;
    if (!institutionId || !(await billing.can(institutionId, feature))) {
      throw new AppError('FEATURE_NOT_IN_PLAN', 403, 'Your college’s plan does not include this.');
    }
    next();
  };
