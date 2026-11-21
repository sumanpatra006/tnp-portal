import { unscopedPrisma } from '@tnp/db';
import { ipKeyGenerator } from 'express-rate-limit';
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
  return { publicRouter: publicInstitutionsRoutes(controller, limiter) };
}
