import { hasPermission, type Permission } from '@tnp/shared';
import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError.js';

/** Allows the request only when the user's role has every listed permission. */
export function authorize(...permissions: [Permission, ...Permission[]]): RequestHandler {
  return (req, _res, next) => {
    const { user } = req;
    if (!user) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
    if (!permissions.every((p) => hasPermission(user.role, p))) {
      throw new AppError('FORBIDDEN', 403, 'You do not have permission to do this.');
    }
    next();
  };
}

/** Allows the request when the user's role has at least one listed permission. */
export function authorizeAny(...permissions: [Permission, ...Permission[]]): RequestHandler {
  return (req, _res, next) => {
    const { user } = req;
    if (!user) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
    if (!permissions.some((p) => hasPermission(user.role, p))) {
      throw new AppError('FORBIDDEN', 403, 'You do not have permission to do this.');
    }
    next();
  };
}
