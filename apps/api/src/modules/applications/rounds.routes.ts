import {
  driveApplicantsSchema,
  driveApplicationsQuery,
  driveSchema,
  idSchema,
  importJobSchema,
  roundResultsInputSchema,
  roundResultsResponseSchema,
} from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { RoundsController } from './rounds.controller.js';

const security = [{ [cookieAuth.name]: [] }];
const byId = z.object({ id: idSchema });
const byImport = z.object({ id: idSchema, importId: idSchema });
const importBody = json(z.object({ import: importJobSchema }));

const paths: Parameters<typeof registry.registerPath>[0][] = [
  {
    method: 'get',
    path: '/drives/{id}/applications',
    summary: 'A drive’s applicants with their round results; filter by round or status',
    request: { params: byId, query: driveApplicationsQuery },
    responses: {
      200: { description: 'Page', ...json(driveApplicantsSchema) },
      ...errors(401, 403, 404),
    },
  },
  {
    method: 'post',
    path: '/drives/{id}/start-rounds',
    summary: 'Start the rounds once registration has closed',
    request: { params: byId },
    responses: {
      200: { description: 'Started', ...json(z.object({ drive: driveSchema })) },
      ...errors(401, 403, 404, 409),
    },
  },
  {
    method: 'post',
    path: '/rounds/{id}/results',
    summary:
      'Record one outcome for many applicants; qualifying the final round selects them, any rejection rejects them',
    request: { params: byId, body: json(roundResultsInputSchema) },
    responses: {
      200: { description: 'Recorded and skipped', ...json(roundResultsResponseSchema) },
      ...errors(400, 401, 403, 404, 409),
    },
  },
  {
    method: 'post',
    path: '/rounds/{id}/results/import',
    summary: 'Upload results as CSV (reg_no, outcome, remarks) and queue its check',
    request: { params: byId },
    responses: {
      202: { description: 'Queued', ...importBody },
      ...errors(400, 401, 403, 404, 409),
    },
  },
  {
    method: 'get',
    path: '/rounds/{id}/results/import/{importId}',
    summary: 'The import’s status, counts and the first 50 problems, unknown reg nos included',
    request: { params: byImport },
    responses: { 200: { description: 'Import', ...importBody }, ...errors(401, 403, 404) },
  },
  {
    method: 'post',
    path: '/rounds/{id}/results/import/{importId}/confirm',
    summary: 'Record the valid rows; confirming again changes nothing',
    request: { params: byImport },
    responses: { 202: { description: 'Queued', ...importBody }, ...errors(401, 403, 404, 409) },
  },
  {
    method: 'get',
    path: '/rounds/{id}/results/import/{importId}/error-report',
    summary: 'A 10-minute download link for every rejected row as CSV',
    request: { params: byImport },
    responses: {
      200: { description: 'Link', ...json(z.object({ url: z.string() })) },
      ...errors(401, 403, 404),
    },
  },
];
for (const p of paths) registry.registerPath({ ...p, tags: ['rounds'], security });

/** Every route needs application:manage; mounted at the API root. */
export function roundsRoutes(
  c: RoundsController,
  authenticate: RequestHandler,
  upload: RequestHandler,
) {
  const router = Router();
  const guard = [authenticate, tenantContext, authorize('application:manage')];
  router.get(
    '/drives/:id/applications',
    guard,
    validate({ params: byId, query: driveApplicationsQuery }),
    c.applicants,
  );
  router.post('/drives/:id/start-rounds', guard, validate({ params: byId }), c.startRounds);
  router.post(
    '/rounds/:id/results',
    guard,
    validate({ params: byId, body: roundResultsInputSchema }),
    c.record,
  );
  router.post('/rounds/:id/results/import', guard, validate({ params: byId }), upload, c.upload);
  router.get(
    '/rounds/:id/results/import/:importId',
    guard,
    validate({ params: byImport }),
    c.importStatus,
  );
  router.post(
    '/rounds/:id/results/import/:importId/confirm',
    guard,
    validate({ params: byImport }),
    c.confirm,
  );
  router.get(
    '/rounds/:id/results/import/:importId/error-report',
    guard,
    validate({ params: byImport }),
    c.errorReport,
  );
  return router;
}
