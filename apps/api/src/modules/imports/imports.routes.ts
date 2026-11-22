import { IMPORT_MAX_BYTES, idSchema, importJobSchema } from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/AppError.js';
import type { ImportsController } from './imports.controller.js';

const security = [{ [cookieAuth.name]: [] }];
const params = z.object({ id: idSchema });
const importBody = z.object({ import: importJobSchema });

registry.registerPath({
  method: 'get',
  path: '/imports/templates/students.csv',
  tags: ['imports'],
  summary: 'The student-list template',
  security,
  responses: { 200: { description: 'CSV file' }, ...errors(401, 403) },
});
registry.registerPath({
  method: 'post',
  path: '/imports',
  tags: ['imports'],
  summary: 'Upload the student list (CSV, at most 5 MB) and queue its validation',
  security,
  request: {
    body: {
      content: {
        'multipart/form-data': {
          schema: z.object({ file: z.string().meta({ format: 'binary' }) }),
        },
      },
    },
  },
  responses: { 202: { description: 'Queued', ...json(importBody) }, ...errors(400, 401, 403) },
});
registry.registerPath({
  method: 'get',
  path: '/imports/{id}',
  tags: ['imports'],
  summary: 'Status, row counts and the first 50 row errors',
  security,
  request: { params },
  responses: { 200: { description: 'Import', ...json(importBody) }, ...errors(401, 403, 404) },
});
registry.registerPath({
  method: 'post',
  path: '/imports/{id}/confirm',
  tags: ['imports'],
  summary: 'Import the valid rows (upsert by registration number); repeating it changes nothing',
  security,
  request: { params },
  responses: {
    202: { description: 'Queued', ...json(importBody) },
    ...errors(401, 403, 404, 409),
  },
});
registry.registerPath({
  method: 'get',
  path: '/imports/{id}/error-report',
  tags: ['imports'],
  summary: 'A 10-minute download link for every invalid row as CSV',
  security,
  request: { params },
  responses: {
    200: { description: 'Link', ...json(z.object({ url: z.string() })) },
    ...errors(401, 403, 404),
  },
});

const parseFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: IMPORT_MAX_BYTES, files: 1, fields: 0 },
}).single('file');

/** Multer's own errors (too large, unexpected field) become a 400 FILE_INVALID. */
export const upload: RequestHandler = (req, res, next) => {
  parseFile(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      const tooLarge = err.code === 'LIMIT_FILE_SIZE';
      next(
        new AppError(
          'FILE_INVALID',
          400,
          tooLarge ? 'The file is larger than 5 MB.' : 'Upload one CSV file in the "file" field.',
        ),
      );
    } else next(err);
  });
};

export function importsRoutes(c: ImportsController, authenticate: RequestHandler): Router {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('student:verify'));
  router.get('/templates/students.csv', c.template);
  router.post('/', upload, c.upload);
  router.get('/:id', validate({ params }), c.get);
  router.post('/:id/confirm', validate({ params }), c.confirm);
  router.get('/:id/error-report', validate({ params }), c.errorReport);
  return router;
}
