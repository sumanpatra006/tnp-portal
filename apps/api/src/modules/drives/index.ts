import type { RequestHandler } from 'express';
import type { DriveQueue } from '../../config/queue.js';
import type { AuditService } from '../audit/index.js';
import type { CompaniesService } from '../companies/index.js';
import type { SettingsService } from '../institutions/settings.service.js';
import type { StudentsService } from '../students/students.service.js';
import { createDrivesController } from './drives.controller.js';
import { drivesRoutes } from './drives.routes.js';
import { createDrivesService } from './drives.service.js';

export type { DrivesService } from './drives.service.js';

export function createDrivesModule(deps: {
  audit: AuditService;
  authenticate: RequestHandler;
  driveQueue: DriveQueue;
  companies: CompaniesService;
  settings: SettingsService;
  students: StudentsService;
}) {
  const service = createDrivesService(deps);
  return { router: drivesRoutes(createDrivesController(service), deps.authenticate), service };
}
