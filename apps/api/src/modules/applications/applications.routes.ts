import { applyInputSchema, idSchema, myApplicationSchema, myApplicationsQuery } from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { ApplicationsController } from './applications.controller.js';

const security = [{ [cookieAuth.name]: [] }];
const params = z.object({ id: idSchema });
const applicationBody = json(z.object({ application: myApplicationSchema }));

registry.registerPath({
  method: 'post',
  path: '/me/applications',
  tags: ['applications'],
  security,
  summary:
    'Apply to a role. Needs an Idempotency-Key header; a repeat with the same key gets the first answer',
  request: {
    headers: z.object({ 'idempotency-key': z.string() }),
    body: json(applyInputSchema),
  },
  responses: {
    201: { description: 'Applied', ...applicationBody },
    ...errors(400, 401, 403, 404, 409, 422, 429),
  },
});
registry.registerPath({
  method: 'post',
  path: '/me/applications/{id}/withdraw',
  tags: ['applications'],
  security,
  summary: 'Withdraw an application while registration is still open',
  request: { params },
  responses: {
    200: { description: 'Withdrawn', ...applicationBody },
    ...errors(401, 403, 404, 409),
  },
});
registry.registerPath({
  method: 'get',
  path: '/me/applications',
  tags: ['applications'],
  security,
  summary: 'The student’s applications, newest first, each with its history',
  request: { query: myApplicationsQuery },
  responses: {
    200: {
      description: 'Page',
      ...json(z.object({ data: z.array(myApplicationSchema), nextCursor: z.string().nullable() })),
    },
    ...errors(400, 401, 403),
  },
});

export function applicationsRoutes(
  c: ApplicationsController,
  authenticate: RequestHandler,
  applyLimit: RequestHandler,
) {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('application:self'));
  router.post('/', applyLimit, validate({ body: applyInputSchema }), c.apply);
  router.post('/:id/withdraw', validate({ params }), c.withdraw);
  router.get('/', validate({ query: myApplicationsQuery }), c.list);
  return router;
}
