import type { RequestHandler } from 'express';
import type { AuditService } from '../audit/index.js';
import type { SettingsService } from '../institutions/settings.service.js';
import type { StudentsService } from '../students/students.service.js';
import { createAnnouncementsController } from './announcements.controller.js';
import { announcementsRoutes, myAnnouncementsRoutes } from './announcements.routes.js';
import { createAnnouncementsService } from './announcements.service.js';

export function createAnnouncementsModule(deps: {
  authenticate: RequestHandler;
  audit: AuditService;
  settings: SettingsService;
  students: StudentsService;
}) {
  const controller = createAnnouncementsController(createAnnouncementsService(deps));
  return {
    router: announcementsRoutes(controller, deps.authenticate),
    studentRouter: myAnnouncementsRoutes(controller, deps.authenticate),
  };
}
