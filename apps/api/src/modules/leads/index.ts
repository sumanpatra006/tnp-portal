import { unscopedPrisma } from '@tnp/db';
import { ipKeyGenerator } from 'express-rate-limit';
import type { Mailer } from '../../config/mailer.js';
import type { Turnstile } from '../../config/turnstile.js';
import { createRateLimiters, type SendCommand } from '../../middleware/rateLimit.js';
import { createLeadsController } from './leads.controller.js';
import { createLeadsRepository } from './leads.repository.js';
import { leadsRoutes } from './leads.routes.js';
import { createLeadsService } from './leads.service.js';

const ONE_HOUR = 60 * 60_000;

export function createLeadsModule(deps: {
  sendCommand: SendCommand;
  turnstile: Turnstile;
  mailer: Mailer;
  salesNotifyEmail: string;
}) {
  const { rateLimit } = createRateLimiters(deps.sendCommand);
  const limiter = rateLimit('leads', {
    windowMs: ONE_HOUR,
    max: 5,
    key: (req) => ipKeyGenerator(req.ip ?? ''),
  });
  const service = createLeadsService({ ...deps, repo: createLeadsRepository(unscopedPrisma) });
  return { router: leadsRoutes(createLeadsController(service), limiter) };
}
