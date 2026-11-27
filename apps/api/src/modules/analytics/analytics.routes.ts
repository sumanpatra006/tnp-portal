import {
  analyticsBreakdownQuery,
  analyticsBreakdownSchema,
  analyticsFilterQuery,
  analyticsSummarySchema,
} from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { AnalyticsController } from './analytics.controller.js';

const security = [{ [cookieAuth.name]: [] }];

const paths: Parameters<typeof registry.registerPath>[0][] = [
  {
    method: 'get',
    path: '/analytics/summary',
    summary:
      'Placement figures for one cohort: eligible and opted-out students, placed count and share, median, average and highest CTC, and offers per student',
    request: { query: analyticsFilterQuery },
    responses: {
      200: { description: 'Figures, at most five minutes old', ...json(analyticsSummarySchema) },
      ...errors(400, 401, 403),
    },
  },
  {
    method: 'get',
    path: '/analytics/breakdown',
    summary:
      'The same figures grouped by department, company, graduation year, or CTC band for the distribution of accepted offers',
    request: { query: analyticsBreakdownQuery },
    responses: {
      200: { description: 'One row per group', ...json(analyticsBreakdownSchema) },
      ...errors(400, 401, 403),
    },
  },
];
for (const p of paths) registry.registerPath({ ...p, tags: ['analytics'], security });

/** Mounted at /analytics; reading the college's placement data needs student:read. */
export function analyticsRoutes(c: AnalyticsController, authenticate: RequestHandler) {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('student:read'));
  router.get('/summary', validate({ query: analyticsFilterQuery }), c.summary);
  router.get('/breakdown', validate({ query: analyticsBreakdownQuery }), c.breakdown);
  return router;
}
