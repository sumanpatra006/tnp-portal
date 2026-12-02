import type { CreateShareLinkInput } from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { ShareLinksService } from './share-links.service.js';

const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};
const driveId = (req: Request) => String(req.params.id);

export function createShareLinksController(service: ShareLinksService) {
  return {
    create: (async (req, res) => {
      const { actor, db } = context(req);
      const input = req.body as CreateShareLinkInput;
      res.status(201).json(await service.create(db, actor, driveId(req), input));
    }) satisfies RequestHandler,

    list: (async (req, res) => {
      res.json({ data: await service.list(context(req).db, driveId(req)) });
    }) satisfies RequestHandler,

    revoke: (async (req, res) => {
      const { actor, db } = context(req);
      const link = await service.revoke(db, actor, driveId(req), String(req.params.linkId));
      res.json({ shareLink: link });
    }) satisfies RequestHandler,

    /** Public: no session, no tenant; the token is the whole credential. */
    view: (async (req, res) => {
      // Viewers may reload freely, but a stale page should never be served from a shared cache.
      res.setHeader('Cache-Control', 'no-store');
      res.json(await service.view(String(req.params.token)));
    }) satisfies RequestHandler,
  };
}

export type ShareLinksController = ReturnType<typeof createShareLinksController>;
