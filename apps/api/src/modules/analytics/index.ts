import type { RequestHandler } from 'express';
import type { Cache } from '../../config/cache.js';
import { createAnalyticsController } from './analytics.controller.js';
import { analyticsRoutes } from './analytics.routes.js';
import { createAnalyticsService } from './analytics.service.js';

export function createAnalyticsModule(deps: { authenticate: RequestHandler; cache: Cache }) {
  const service = createAnalyticsService(deps);
  return {
    router: analyticsRoutes(createAnalyticsController(service), deps.authenticate),
    service,
  };
}

export type { AnalyticsService } from './analytics.service.js';
