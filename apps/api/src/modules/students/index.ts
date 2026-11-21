import type { RequestHandler } from 'express';
import type { FilesService } from '../files/files.service.js';
import type { SettingsService } from '../institutions/settings.service.js';
import type { VerificationService } from '../verification/verification.service.js';
import { createStudentsController } from './students.controller.js';
import { staffStudentsRoutes, studentsRoutes } from './students.routes.js';
import { createStudentsService } from './students.service.js';

export function createStudentsModule(deps: {
  authenticate: RequestHandler;
  files: FilesService;
  settings: SettingsService;
  verification: VerificationService;
}) {
  const service = createStudentsService(deps);
  const controller = createStudentsController(service);
  return {
    router: studentsRoutes(controller, deps.authenticate),
    staffRouter: staffStudentsRoutes(controller, deps.authenticate),
    service,
  };
}
