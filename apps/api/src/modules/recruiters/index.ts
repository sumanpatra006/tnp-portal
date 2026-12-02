import type { RequestHandler } from 'express';
import type { Storage } from '../../config/storage.js';
import type { ApplicationsService } from '../applications/index.js';
import type { RoundsService } from '../applications/rounds.service.js';
import type { AuditService } from '../audit/index.js';
import type { CompaniesService } from '../companies/index.js';
import type { DrivesService } from '../drives/index.js';
import type { ExportsService } from '../exports/index.js';
import type { FilesService } from '../files/files.service.js';
import type { SettingsService } from '../institutions/settings.service.js';
import type { OffersService } from '../offers/index.js';
import type { UsersService } from '../users/users.service.js';
import { createRecruitersController } from './recruiters.controller.js';
import {
  companyRecruitersRoutes,
  driveRecruitersRoutes,
  offerSubmissionsRoutes,
  recruiterRoutes,
} from './recruiters.routes.js';
import { createRecruitersService } from './recruiters.service.js';

export type { RecruitersService } from './recruiters.service.js';

export function createRecruitersModule(deps: {
  audit: AuditService;
  authenticate: RequestHandler;
  users: UsersService;
  companies: CompaniesService;
  drives: DrivesService;
  rounds: RoundsService;
  applications: ApplicationsService;
  offers: OffersService;
  exports: ExportsService;
  files: FilesService;
  settings: SettingsService;
  storage: Storage;
}) {
  const service = createRecruitersService(deps);
  const controller = createRecruitersController(service);
  return {
    companies: companyRecruitersRoutes(controller, deps.authenticate),
    drives: driveRecruitersRoutes(controller, deps.authenticate),
    offerSubmissions: offerSubmissionsRoutes(controller, deps.authenticate),
    recruiter: recruiterRoutes(controller, deps.authenticate),
    service,
  };
}
