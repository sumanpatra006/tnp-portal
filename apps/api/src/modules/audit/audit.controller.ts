import type { AuditQuery } from '@tnp/shared';
import type { RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { AuditService } from './audit.service.js';

export function createAuditController(service: AuditService) {
  return {
    list: (async (req, res) => {
      if (!req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
      res.json(await service.list(req.db, req.query as unknown as AuditQuery));
    }) satisfies RequestHandler,
  };
}

export type AuditController = ReturnType<typeof createAuditController>;
