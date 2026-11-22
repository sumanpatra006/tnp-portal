import { resumeQuery, resumeSchema } from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { ResumeController } from './resume.controller.js';

registry.registerPath({
  method: 'get',
  path: '/me/resume',
  tags: ['profile'],
  summary: 'The student’s resume PDF; renders it first if the profile changed',
  security: [{ [cookieAuth.name]: [] }],
  request: { query: resumeQuery },
  responses: {
    200: { description: 'Ready (with a 10-minute link) or failed', ...json(resumeSchema) },
    202: { description: 'Rendering; ask again shortly', ...json(resumeSchema) },
    ...errors(400, 401, 403, 404),
  },
});

export function resumeRoutes(c: ResumeController, authenticate: RequestHandler) {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('profile:self'));
  router.get('/', validate({ query: resumeQuery }), c.get);
  return router;
}
