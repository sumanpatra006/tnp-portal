import type { DriveApplicationsQuery, RoundResultsInput } from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { UploadedFile } from '../imports/index.js';
import type { RoundsService } from './rounds.service.js';

const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};
const param = (req: Request, name: string) => String(req.params[name]);

export function createRoundsController(service: RoundsService) {
  return {
    applicants: (async (req, res) => {
      const { db } = context(req);
      const query = req.query as unknown as DriveApplicationsQuery;
      res.json(await service.applicants(db, param(req, 'id'), query));
    }) satisfies RequestHandler,

    startRounds: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ drive: await service.startRounds(db, actor, param(req, 'id')) });
    }) satisfies RequestHandler,

    record: (async (req, res) => {
      const { actor, db } = context(req);
      const input = req.body as RoundResultsInput;
      res.json(await service.record(db, actor, param(req, 'id'), input));
    }) satisfies RequestHandler,

    upload: (async (req, res) => {
      const { actor, db } = context(req);
      const file = (req as Request & { file?: UploadedFile }).file;
      res
        .status(202)
        .json({ import: await service.uploadResults(db, actor, param(req, 'id'), file) });
    }) satisfies RequestHandler,

    importStatus: (async (req, res) => {
      const { db } = context(req);
      res.json({
        import: await service.resultsImport(db, param(req, 'id'), param(req, 'importId')),
      });
    }) satisfies RequestHandler,

    confirm: (async (req, res) => {
      const { actor, db } = context(req);
      const job = await service.confirmResults(db, actor, param(req, 'id'), param(req, 'importId'));
      res.status(202).json({ import: job });
    }) satisfies RequestHandler,

    errorReport: (async (req, res) => {
      const { db } = context(req);
      const url = await service.resultsErrorReport(db, param(req, 'id'), param(req, 'importId'));
      res.json({ url });
    }) satisfies RequestHandler,
  };
}

export type RoundsController = ReturnType<typeof createRoundsController>;
