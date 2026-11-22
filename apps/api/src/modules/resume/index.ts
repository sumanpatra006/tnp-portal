import type { RequestHandler } from 'express';
import type { ResumeQueue } from '../../config/queue.js';
import type { Storage } from '../../config/storage.js';
import type { SettingsService } from '../institutions/settings.service.js';
import type { StudentsService } from '../students/students.service.js';
import { createResumeController } from './resume.controller.js';
import { resumeRoutes } from './resume.routes.js';
import { createResumeService } from './resume.service.js';

export function createResumeModule(deps: {
  authenticate: RequestHandler;
  storage: Storage;
  resumeQueue: ResumeQueue;
  settings: SettingsService;
  students: StudentsService;
}) {
  const service = createResumeService(deps);
  return { router: resumeRoutes(createResumeController(service), deps.authenticate), service };
}
