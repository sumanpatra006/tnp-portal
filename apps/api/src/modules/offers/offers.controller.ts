import type { IssueOfferInput } from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { OffersService } from './offers.service.js';

const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};
const id = (req: Request) => String(req.params.id);

export function createOffersController(service: OffersService) {
  return {
    issue: (async (req, res) => {
      const { actor, db } = context(req);
      const offer = await service.issue(db, actor, id(req), req.body as IssueOfferInput);
      res.status(201).json({ offer });
    }) satisfies RequestHandler,

    revoke: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ offer: await service.revoke(db, actor, id(req)) });
    }) satisfies RequestHandler,

    forDrive: (async (req, res) => {
      res.json({ data: await service.forDrive(context(req).db, id(req)) });
    }) satisfies RequestHandler,

    mine: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ data: await service.mine(db, actor) });
    }) satisfies RequestHandler,

    one: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ offer: await service.one(db, actor, id(req)) });
    }) satisfies RequestHandler,

    accept: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ offer: await service.accept(db, actor, id(req)) });
    }) satisfies RequestHandler,

    decline: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ offer: await service.decline(db, actor, id(req)) });
    }) satisfies RequestHandler,
  };
}

export type OffersController = ReturnType<typeof createOffersController>;
