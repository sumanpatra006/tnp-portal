import type { RequestHandler } from 'express';
import type { Storage } from '../../config/storage.js';
import type { AnalyticsService } from '../analytics/index.js';
import type { ApplicationsService } from '../applications/index.js';
import type { AuditService } from '../audit/index.js';
import type { DrivesService } from '../drives/index.js';
import type { FilesService } from '../files/files.service.js';
import type { SettingsService } from '../institutions/settings.service.js';
import type { StudentsService } from '../students/students.service.js';
import { createOffersController } from './offers.controller.js';
import { myOffersRoutes, offersRoutes } from './offers.routes.js';
import { createOffersService } from './offers.service.js';

export type { OffersService } from './offers.service.js';

export function createOffersModule(deps: {
  authenticate: RequestHandler;
  audit: AuditService;
  storage: Storage;
  applications: ApplicationsService;
  students: StudentsService;
  drives: DrivesService;
  settings: SettingsService;
  files: FilesService;
  analytics: AnalyticsService;
}) {
  const service = createOffersService(deps);
  const controller = createOffersController(service);
  return {
    staffRouter: offersRoutes(controller, deps.authenticate),
    router: myOffersRoutes(controller, deps.authenticate),
    service,
  };
}
