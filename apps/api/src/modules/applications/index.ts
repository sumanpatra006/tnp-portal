import type { RequestHandler } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import { createRateLimiters, type SendCommand } from '../../middleware/rateLimit.js';
import { createIdempotency } from '../../utils/idempotency.js';
import type { DrivesService } from '../drives/index.js';
import type { SettingsService } from '../institutions/settings.service.js';
import type { ResumeService } from '../resume/resume.service.js';
import type { StudentsService } from '../students/students.service.js';
import { createApplicationsController } from './applications.controller.js';
import { applicationsRoutes } from './applications.routes.js';
import { createApplicationsService } from './applications.service.js';

export type { ApplicationsService } from './applications.service.js';

export function createApplicationsModule(deps: {
  authenticate: RequestHandler;
  sendCommand: SendCommand;
  students: StudentsService;
  drives: DrivesService;
  settings: SettingsService;
  resume: ResumeService;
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
  return { router: applicationsRoutes(controller, deps.authenticate, applyLimit), service };
}
