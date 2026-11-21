import type { CursorPaginationQuery, OverridePlanInput } from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import { setAccessCookie } from '../auth/cookies.js';
import type { PlatformService } from './platform.service.js';

/** The signed-in super admin and the platform client, set by authenticate + tenantContext. */
const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};

export function createPlatformController(service: PlatformService, isProduction: boolean) {
  return {
    institutions: (async (req, res) => {
      const query = req.query as unknown as CursorPaginationQuery;
      res.json(await service.institutions(context(req).db, query));
    }) satisfies RequestHandler,

    institution: (async (req, res) => {
      res.json(await service.institution(context(req).db, String(req.params.id)));
    }) satisfies RequestHandler,

    suspend: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ institution: await service.setActive(db, actor, String(req.params.id), false) });
    }) satisfies RequestHandler,

    reactivate: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ institution: await service.setActive(db, actor, String(req.params.id), true) });
    }) satisfies RequestHandler,

    overridePlan: (async (req, res) => {
      const { actor, db } = context(req);
      const input = req.body as OverridePlanInput;
      res.json({
        institution: await service.overridePlan(db, actor, String(req.params.id), input),
      });
    }) satisfies RequestHandler,

    /** Swaps only the access cookie; the admin's refresh cookie brings their own session back. */
    impersonate: (async (req, res) => {
      const { actor } = context(req);
      const { user, access } = await service.impersonate(actor, String(req.params.userId), req.ip);
      setAccessCookie(res, access, isProduction);
      res.json({ user });
    }) satisfies RequestHandler,
  };
}

export type PlatformController = ReturnType<typeof createPlatformController>;
