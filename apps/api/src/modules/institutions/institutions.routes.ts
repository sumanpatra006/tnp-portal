import { institutionSignupResponseSchema, institutionSignupSchema } from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { errors, json, registry } from '../../config/openapi.js';
import { validate } from '../../middleware/validate.js';
import type { InstitutionsController } from './institutions.controller.js';

registry.registerPath({
  method: 'post',
  path: '/public/institutions',
  tags: ['public'],
  summary:
    'Self-serve sign-up: a new college on a free trial (Turnstile-checked, 5 an hour per IP)',
  request: { body: json(institutionSignupSchema) },
  responses: {
    201: { description: 'Created', ...json(institutionSignupResponseSchema) },
    ...errors(400, 409, 429),
  },
});

/** Public: no sign-in, so the rate limit runs first and counts rejected requests too. */
export function publicInstitutionsRoutes(c: InstitutionsController, limiter: RequestHandler) {
  const router = Router();
  router.post('/', limiter, validate({ body: institutionSignupSchema }), c.signup);
  return router;
}
