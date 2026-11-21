import { unscopedPrisma } from '@tnp/db';
import type { RequestHandler } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import type { AuditService } from '../audit/index.js';
import { createSettingsController } from './settings.controller.js';
import { settingsRoutes } from './settings.routes.js';
import { createSettingsService } from './settings.service.js';
import type { Turnstile } from '../../config/turnstile.js';
import { createRateLimiters, type SendCommand } from '../../middleware/rateLimit.js';
import type { AccountService } from '../auth/account.service.js';
import { passwordService } from '../auth/password.service.js';
import { createInstitutionsController } from './institutions.controller.js';
import { createInstitutionsRepository } from './institutions.repository.js';
import { publicInstitutionsRoutes } from './institutions.routes.js';
import { createInstitutionsService } from './institutions.service.js';

const ONE_HOUR = 60 * 60_000;

export function createInstitutionsModule(deps: {
  sendCommand: SendCommand;
  turnstile: Turnstile;
  account: AccountService;
  audit: AuditService;
  authenticate: RequestHandler;
}) {
  const { rateLimit } = createRateLimiters(deps.sendCommand);
  const limiter = rateLimit('signup', {
    windowMs: ONE_HOUR,
    max: 5,
    key: (req) => ipKeyGenerator(req.ip ?? ''),
  });
  const service = createInstitutionsService({
    repo: createInstitutionsRepository(unscopedPrisma),
    turnstile: deps.turnstile,
    account: deps.account,
    passwords: passwordService,
  });
  const controller = createInstitutionsController(service);
  const settingsService = createSettingsService({ audit: deps.audit });
  return {
    publicRouter: publicInstitutionsRoutes(controller, limiter),
    ...settingsRoutes(createSettingsController(settingsService), deps.authenticate),
    settings: settingsService,
  };
}
