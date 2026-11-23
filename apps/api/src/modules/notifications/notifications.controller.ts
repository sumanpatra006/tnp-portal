import type { MarkReadInput, NotificationsQuery, UpdatePreferencesInput } from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { NotificationsService } from './notifications.service.js';

const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};

export function createNotificationsController(service: NotificationsService) {
  return {
    list: (async (req, res) => {
      const { actor, db } = context(req);
      res.json(await service.list(db, actor, req.query as unknown as NotificationsQuery));
    }) satisfies RequestHandler,

    markRead: (async (req, res) => {
      const { actor, db } = context(req);
      res.json(await service.markRead(db, actor, req.body as MarkReadInput));
    }) satisfies RequestHandler,

    preferences: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ data: await service.preferences(db, actor) });
    }) satisfies RequestHandler,

    savePreferences: (async (req, res) => {
      const { actor, db } = context(req);
      const body = req.body as UpdatePreferencesInput;
      res.json({ data: await service.savePreferences(db, actor, body) });
    }) satisfies RequestHandler,
  };
}

export type NotificationsController = ReturnType<typeof createNotificationsController>;
