import type { Request, RequestHandler } from 'express';
import type { UploadUrlRequest } from '@tnp/shared';
import { AppError } from '../../utils/AppError.js';
import type { FilesService } from './files.service.js';

/** The signed-in user and their tenant client, set by authenticate + tenantContext. */
const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};

export function createFilesController(service: FilesService) {
  return {
    uploadUrl: (async (req, res) => {
      const { actor, db } = context(req);
      res.status(201).json(await service.createUploadUrl(db, actor, req.body as UploadUrlRequest));
    }) satisfies RequestHandler,

    confirm: (async (req, res) => {
      const { actor, db } = context(req);
      const { storageKey } = req.body as { storageKey: string };
      res.status(202).json({ upload: await service.confirm(db, actor, storageKey) });
    }) satisfies RequestHandler,

    viewUrl: (async (req, res) => {
      const { actor, db } = context(req);
      res.json(await service.viewUrl(db, actor, String(req.params.key)));
    }) satisfies RequestHandler,
  };
}

export type FilesController = ReturnType<typeof createFilesController>;
