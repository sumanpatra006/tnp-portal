import {
  cursorPaginationQuery,
  overridePlanSchema,
  platformInstitutionDetailSchema,
  platformInstitutionParams,
  platformInstitutionSchema,
  platformInstitutionsPageSchema,
  platformUserParams,
  userResponseSchema,
} from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { PlatformController } from './platform.controller.js';

const security = [{ [cookieAuth.name]: [] }];
const institutionBody = z.object({ institution: platformInstitutionSchema });
const params = platformInstitutionParams;

registry.registerPath({
  method: 'get',
  path: '/platform/institutions',
  tags: ['platform'],
  summary: 'Every institution with its plan, subscription status and usage (super admin)',
  security,
  request: { query: cursorPaginationQuery },
  responses: {
    200: { description: 'Page', ...json(platformInstitutionsPageSchema) },
    ...errors(400, 401, 403),
  },
});
registry.registerPath({
  method: 'get',
  path: '/platform/institutions/{id}',
  tags: ['platform'],
  summary: 'One institution and its staff accounts (super admin)',
  security,
  request: { params },
  responses: {
    200: { description: 'Institution', ...json(platformInstitutionDetailSchema) },
    ...errors(401, 403, 404),
  },
});
for (const [action, summary] of [
  ['suspend', 'Suspend: nobody can sign in, and every session ends'],
  ['reactivate', 'Reactivate a suspended institution'],
] as const) {
  registry.registerPath({
    method: 'post',
    path: `/platform/institutions/{id}/${action}`,
    tags: ['platform'],
    summary,
    security,
    request: { params },
    responses: {
      200: { description: 'Done', ...json(institutionBody) },
      ...errors(401, 403, 404),
    },
  });
}
registry.registerPath({
  method: 'patch',
  path: '/platform/institutions/{id}/plan',
  tags: ['platform'],
  summary: 'Override the plan, and optionally the subscription status',
  security,
  request: { params, body: json(overridePlanSchema) },
  responses: {
    200: { description: 'Updated', ...json(institutionBody) },
    ...errors(400, 401, 403, 404),
  },
});
registry.registerPath({
  method: 'post',
  path: '/platform/impersonate/{userId}',
  tags: ['platform'],
  summary:
    'Act as a college user for 30 minutes, without a refresh token; every request is audited',
  security,
  request: { params: platformUserParams },
  responses: {
    200: { description: 'Acting as the user', ...json(userResponseSchema) },
    ...errors(401, 403, 404),
  },
});

export function platformRoutes(c: PlatformController, authenticate: RequestHandler): Router {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('platform:manage'));
  router.get('/institutions', validate({ query: cursorPaginationQuery }), c.institutions);
  router.get('/institutions/:id', validate({ params }), c.institution);
  router.post('/institutions/:id/suspend', validate({ params }), c.suspend);
  router.post('/institutions/:id/reactivate', validate({ params }), c.reactivate);
  router.patch(
    '/institutions/:id/plan',
    validate({ params, body: overridePlanSchema }),
    c.overridePlan,
  );
  router.post('/impersonate/:userId', validate({ params: platformUserParams }), c.impersonate);
  return router;
}
