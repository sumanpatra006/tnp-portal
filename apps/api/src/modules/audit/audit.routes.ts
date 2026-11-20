import { auditPageSchema, auditQuerySchema } from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { AuditController } from './audit.controller.js';

registry.registerPath({
  method: 'get',
  path: '/audit',
  tags: ['audit'],
  summary: 'Your institution’s audit log, newest first (read-only)',
  security: [{ [cookieAuth.name]: [] }],
  request: { query: auditQuerySchema },
  responses: { 200: { description: 'Page', ...json(auditPageSchema) }, ...errors(400, 401, 403) },
});

/** The only audit route: there is deliberately no way to change or delete audit rows. */
export function auditRoutes(c: AuditController, authenticate: RequestHandler): Router {
  const router = Router();
  router.get(
    '/',
    authenticate,
    tenantContext,
    authorize('audit:read'),
    validate({ query: auditQuerySchema }),
    c.list,
  );
  return router;
}
