import { createLeadSchema } from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { errors, json, registry } from '../../config/openapi.js';
import { validate } from '../../middleware/validate.js';
import type { LeadsController } from './leads.controller.js';

registry.registerPath({
  method: 'post',
  path: '/public/leads',
  tags: ['public'],
  summary: 'Book-a-demo request from the website (Turnstile-checked, 5 an hour per IP)',
  request: { body: json(createLeadSchema) },
  responses: { 204: { description: 'Received' }, ...errors(400, 403, 429) },
});

/** Public: no sign-in, so the rate limit runs first and counts rejected requests too. */
export function leadsRoutes(c: LeadsController, limiter: RequestHandler): Router {
  const router = Router();
  router.post('/', limiter, validate({ body: createLeadSchema }), c.create);
  return router;
}
