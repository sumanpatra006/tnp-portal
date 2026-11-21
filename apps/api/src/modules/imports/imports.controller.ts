import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import { STUDENT_TEMPLATE, type ImportsService, type UploadedFile } from './imports.service.js';

/** The signed-in user and their tenant client, set by authenticate + tenantContext. */
const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};

export function createImportsController(service: ImportsService) {
  return {
    template: ((_req, res) => {
      res.type('text/csv').attachment('students.csv').send(STUDENT_TEMPLATE);
    }) satisfies RequestHandler,

    upload: (async (req, res) => {
      const { actor, db } = context(req);
      const file = (req as Request & { file?: UploadedFile }).file;
      res.status(202).json({ import: await service.upload(db, actor, file) });
    }) satisfies RequestHandler,

    get: (async (req, res) => {
      const { db } = context(req);
      res.json({ import: await service.get(db, String(req.params.id)) });
    }) satisfies RequestHandler,

    confirm: (async (req, res) => {
      const { actor, db } = context(req);
      res.status(202).json({ import: await service.confirm(db, actor, String(req.params.id)) });
    }) satisfies RequestHandler,

    errorReport: (async (req, res) => {
      const { db } = context(req);
      res.json({ url: await service.errorReportUrl(db, String(req.params.id)) });
    }) satisfies RequestHandler,
  };
}

export type ImportsController = ReturnType<typeof createImportsController>;
