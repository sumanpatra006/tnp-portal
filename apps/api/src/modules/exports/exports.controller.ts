import type { CreateExportBody, CursorPaginationQuery } from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { ExportsService } from './exports.service.js';

const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};
const id = (req: Request) => String(req.params.id);

export function createExportsController(service: ExportsService) {
  return {
    create: (async (req, res) => {
      const { actor, db } = context(req);
      const body = req.body as CreateExportBody;
      res.status(202).json({ export: await service.create(db, actor, body) });
    }) satisfies RequestHandler,

    list: (async (req, res) => {
      const query = req.query as unknown as CursorPaginationQuery;
      res.json(await service.list(context(req).db, query));
    }) satisfies RequestHandler,

    get: (async (req, res) => {
      res.json({ export: await service.get(context(req).db, id(req)) });
    }) satisfies RequestHandler,

    download: (async (req, res) => {
      res.json({ url: await service.downloadUrl(context(req).db, id(req)) });
    }) satisfies RequestHandler,
  };
}

export type ExportsController = ReturnType<typeof createExportsController>;
