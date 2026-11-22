import type { RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { ResumeService } from './resume.service.js';

export function createResumeController(service: ResumeService) {
  return {
    get: (async (req, res) => {
      if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
      const resume = await service.get(req.db, req.user, req.query);
      // 202 while the worker is still rendering: ask again shortly.
      res.status(resume.status === 'RENDERING' ? 202 : 200).json(resume);
    }) satisfies RequestHandler,
  };
}

export type ResumeController = ReturnType<typeof createResumeController>;
