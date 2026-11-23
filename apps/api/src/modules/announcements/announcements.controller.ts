import type {
  AnnouncementsQuery,
  CreateAnnouncementInput,
  UpdateAnnouncementInput,
} from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { AnnouncementsService } from './announcements.service.js';

const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};
const id = (req: Request) => String(req.params.id);

export function createAnnouncementsController(service: AnnouncementsService) {
  return {
    create: (async (req, res) => {
      const { actor, db } = context(req);
      res.status(201).json(await service.create(db, actor, req.body as CreateAnnouncementInput));
    }) satisfies RequestHandler,

    list: (async (req, res) => {
      res.json(await service.list(context(req).db, req.query as unknown as AnnouncementsQuery));
    }) satisfies RequestHandler,

    get: (async (req, res) => {
      res.json({ announcement: await service.get(context(req).db, id(req)) });
    }) satisfies RequestHandler,

    update: (async (req, res) => {
      const { actor, db } = context(req);
      const body = req.body as UpdateAnnouncementInput;
      res.json({ announcement: await service.update(db, actor, id(req), body) });
    }) satisfies RequestHandler,

    remove: (async (req, res) => {
      const { actor, db } = context(req);
      await service.remove(db, actor, id(req));
      res.status(204).end();
    }) satisfies RequestHandler,

    mine: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ data: await service.mine(db, actor) });
    }) satisfies RequestHandler,
  };
}

export type AnnouncementsController = ReturnType<typeof createAnnouncementsController>;
