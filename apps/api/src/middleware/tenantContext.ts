import { forTenant, unscopedPrisma } from '@tnp/db';
import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError.js';

// Same client type as a tenant client, without the scoping. Platform routes only.
const platformDb = unscopedPrisma.$extends({});
const PLATFORM_PATH = /^\/api\/v1\/platform(\/|$)/;

/** Gives the request a database client limited to the signed-in user's institution. */
export const tenantContext: RequestHandler = (req, _res, next) => {
  if (!req.user) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  const { institutionId } = req.user;

  if (institutionId) {
    req.db = forTenant(institutionId);
  } else if (PLATFORM_PATH.test(req.originalUrl.split('?')[0] ?? '')) {
    req.db = platformDb;
  } else {
    // A user without an institution (the platform admin) has no tenant data to work on here.
    throw new AppError('FORBIDDEN', 403, 'You do not have access to this.');
  }
  next();
};
