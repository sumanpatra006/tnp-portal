import type { RequestHandler } from 'express';
import type { FileQueue } from '../../config/queue.js';
import type { Storage } from '../../config/storage.js';
import { createFilesController } from './files.controller.js';
import { filesRoutes } from './files.routes.js';
import { createFilesService } from './files.service.js';

export function createFilesModule(deps: {
  authenticate: RequestHandler;
  storage: Storage;
  fileQueue: FileQueue;
}) {
  const service = createFilesService({ storage: deps.storage, queue: deps.fileQueue });
  return { router: filesRoutes(createFilesController(service), deps.authenticate), service };
}
