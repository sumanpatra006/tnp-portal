import type { RequestHandler } from 'express';
import type { ExportQueue } from '../../config/queue.js';
import type { Storage } from '../../config/storage.js';
import type { AuditService } from '../audit/index.js';
import { createExportsController } from './exports.controller.js';
import { exportsRoutes } from './exports.routes.js';
import { createExportsService } from './exports.service.js';

export function createExportsModule(deps: {
  authenticate: RequestHandler;
  audit: AuditService;
  exportQueue: ExportQueue;
  storage: Storage;
}) {
  const service = createExportsService(deps);
  return { router: exportsRoutes(createExportsController(service), deps.authenticate), service };
}

export type { ExportsService } from './exports.service.js';
