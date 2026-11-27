import type { AnalyticsBreakdownQuery, AnalyticsFilter } from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { AnalyticsService } from './analytics.service.js';

// The college comes from the signed-in user's token, never from the request.
const context = (req: Request) => {
  if (!req.db || !req.user?.institutionId) {
    throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  }
  return { db: req.db, institutionId: req.user.institutionId };
};

export function createAnalyticsController(service: AnalyticsService) {
  return {
    summary: (async (req, res) => {
      const { db, institutionId } = context(req);
      const filter = req.query as unknown as AnalyticsFilter;
      res.json(await service.summary(db, institutionId, filter));
    }) satisfies RequestHandler,

    breakdown: (async (req, res) => {
      const { db, institutionId } = context(req);
      const query = req.query as unknown as AnalyticsBreakdownQuery;
      res.json(await service.breakdown(db, institutionId, query));
    }) satisfies RequestHandler,
  };
}

export type AnalyticsController = ReturnType<typeof createAnalyticsController>;
