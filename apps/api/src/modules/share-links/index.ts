import { unscopedPrisma } from '@tnp/db';
import type { RequestHandler } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import { createRateLimiters, type SendCommand } from '../../middleware/rateLimit.js';
import type { RoundsService } from '../applications/rounds.service.js';
import type { AuditService } from '../audit/index.js';
import type { DrivesService } from '../drives/index.js';
import type { SettingsService } from '../institutions/settings.service.js';
import { createShareLinksController } from './share-links.controller.js';
import { createShareTokenRepository } from './share-links.repository.js';
import { publicShareRoutes, shareLinksRoutes } from './share-links.routes.js';
import { createShareLinksService } from './share-links.service.js';

export type { ShareLinksService } from './share-links.service.js';

export function createShareLinksModule(deps: {
  audit: AuditService;
  authenticate: RequestHandler;
  sendCommand: SendCommand;
  drives: DrivesService;
  rounds: RoundsService;
  settings: SettingsService;
  webOrigin: string;
}) {
  const { rateLimit } = createRateLimiters(deps.sendCommand);
  // Room for a page that refreshes every 30 seconds in a few tabs, not for a scraper.
  const limiter = rateLimit('share', {
    windowMs: 60_000,
    max: 30,
    key: (req) => ipKeyGenerator(req.ip ?? ''),
  });
  // A token is resolved before any tenant is known, so that lookup takes the platform client.
  const service = createShareLinksService({
    ...deps,
    tokens: createShareTokenRepository(unscopedPrisma),
  });
  const controller = createShareLinksController(service);
  return {
    router: shareLinksRoutes(controller, deps.authenticate),
    publicRouter: publicShareRoutes(controller, limiter),
    service,
  };
}
