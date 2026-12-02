import type { RequestHandler } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import { createRateLimiters, type SendCommand } from '../../middleware/rateLimit.js';
import { createIdempotency } from '../../utils/idempotency.js';
import type { AuditService } from '../audit/index.js';
import type { DrivesService } from '../drives/index.js';
import type { ImportsService } from '../imports/index.js';
import type { SettingsService } from '../institutions/settings.service.js';
import type { ResumeService } from '../resume/resume.service.js';
import type { StudentsService } from '../students/students.service.js';
import { createApplicationsController } from './applications.controller.js';
import { applicationsRoutes } from './applications.routes.js';
import { createApplicationsService } from './applications.service.js';
import { createRoundsController } from './rounds.controller.js';
import { roundsRoutes } from './rounds.routes.js';
import { createRoundsService } from './rounds.service.js';

export type { ApplicationsService } from './applications.service.js';
export type { RoundsService } from './rounds.service.js';

export function createApplicationsModule(deps: {
  authenticate: RequestHandler;
  sendCommand: SendCommand;
  students: StudentsService;
  drives: DrivesService;
  settings: SettingsService;
  resume: ResumeService;
  audit: AuditService;
  imports: ImportsService;
  upload: RequestHandler;
}) {
  const service = createApplicationsService(deps);
  const { rateLimit } = createRateLimiters(deps.sendCommand);
  // Per student: enough for a busy drive day, not for a script.
  const applyLimit = rateLimit('apply', {
    windowMs: 60_000,
    max: 30,
    key: (req) => req.user?.id ?? ipKeyGenerator(req.ip ?? ''),
  });
  const controller = createApplicationsController(service, createIdempotency(deps.sendCommand));
  const rounds = createRoundsService(deps);
  return {
    router: applicationsRoutes(controller, deps.authenticate, applyLimit),
    staffRouter: roundsRoutes(createRoundsController(rounds), deps.authenticate, deps.upload),
    service,
    rounds,
  };
}
