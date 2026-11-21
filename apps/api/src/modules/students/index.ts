import type { RequestHandler } from 'express';
import type { FilesService } from '../files/files.service.js';
import type { SettingsService } from '../institutions/settings.service.js';
import { createStudentsController } from './students.controller.js';
import { studentsRoutes } from './students.routes.js';
import { createStudentsService } from './students.service.js';

export function createStudentsModule(deps: {
  authenticate: RequestHandler;
  files: FilesService;
  settings: SettingsService;
}) {
  const service = createStudentsService(deps);
  return { router: studentsRoutes(createStudentsController(service), deps.authenticate), service };
}
