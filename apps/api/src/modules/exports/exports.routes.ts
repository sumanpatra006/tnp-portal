import { createExportSchema, cursorPaginationQuery, exportJobSchema, idSchema } from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { ExportsController } from './exports.controller.js';

const security = [{ [cookieAuth.name]: [] }];
const params = z.object({ id: idSchema });
const one = json(z.object({ export: exportJobSchema }));

const paths: Parameters<typeof registry.registerPath>[0][] = [
  {
    method: 'post',
    path: '/exports',
    summary:
      'Ask for a list as CSV or XLSX, or a drive’s applicant resumes as a ZIP. Personal columns are masked unless includePii is set',
    request: { body: json(createExportSchema) },
    responses: {
      202: { description: 'Queued; poll the export until it is READY', ...one },
      ...errors(400, 401, 403, 404),
    },
  },
  {
    method: 'get',
    path: '/exports',
    summary: 'Exports this college has asked for, newest first',
    request: { query: cursorPaginationQuery },
    responses: {
      200: {
        description: 'Exports',
        ...json(z.object({ data: z.array(exportJobSchema), nextCursor: z.string().nullable() })),
      },
      ...errors(400, 401, 403),
    },
  },
  {
    method: 'get',
    path: '/exports/{id}',
    summary: 'One export, to follow its progress',
    request: { params },
    responses: { 200: { description: 'Export', ...one }, ...errors(401, 403, 404) },
  },
  {
    method: 'get',
    path: '/exports/{id}/download',
    summary: 'A link to the finished file, good for ten minutes',
    request: { params },
    responses: {
      200: { description: 'Link', ...json(z.object({ url: z.url() })) },
      ...errors(401, 403, 404, 409),
    },
  },
];
for (const p of paths) registry.registerPath({ ...p, tags: ['exports'], security });

/** Mounted at /exports; every route needs export:create. */
export function exportsRoutes(c: ExportsController, authenticate: RequestHandler) {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('export:create'));
  router.post('/', validate({ body: createExportSchema }), c.create);
  router.get('/', validate({ query: cursorPaginationQuery }), c.list);
  router.get('/:id', validate({ params }), c.get);
  router.get('/:id/download', validate({ params }), c.download);
  return router;
}
