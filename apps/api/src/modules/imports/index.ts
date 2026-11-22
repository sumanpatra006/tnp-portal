import type { RequestHandler } from 'express';
import type { ImportQueue } from '../../config/queue.js';
import type { Storage } from '../../config/storage.js';
import type { AuditService } from '../audit/index.js';
import { createImportsController } from './imports.controller.js';
import { importsRoutes } from './imports.routes.js';
import { createImportsService } from './imports.service.js';

export type { ImportsService, ImportScope, UploadedFile } from './imports.service.js';
export { upload } from './imports.routes.js';

export function createImportsModule(deps: {
  authenticate: RequestHandler;
  storage: Storage;
  importQueue: ImportQueue;
  audit: AuditService;
}) {
  const service = createImportsService({ ...deps, queue: deps.importQueue });
  return { router: importsRoutes(createImportsController(service), deps.authenticate), service };
}
