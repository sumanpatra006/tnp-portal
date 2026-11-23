import express, { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { errors, json, registry } from '../../config/openapi.js';
import type { EmailService } from './email.service.js';

registry.registerPath({
  method: 'post',
  path: '/webhooks/resend',
  tags: ['email'],
  summary: 'Resend delivery reports: Svix-signed raw body, deduplicated by the Svix id',
  request: { body: json(z.object({ type: z.string() }).loose()) },
  responses: {
    200: { description: 'Received (also for a replayed or ignored event)' },
    ...errors(400),
  },
});

/**
 * Mounted before the JSON parser and CSRF check: the signature covers the exact raw bytes, and
 * Resend sends no CSRF token. The signature is the authentication.
 */
export function emailWebhookRoutes(service: EmailService) {
  const router = Router();
  const resend: RequestHandler = async (req, res) => {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    await service.receiveResend(raw, {
      id: req.get('svix-id'),
      timestamp: req.get('svix-timestamp'),
      signature: req.get('svix-signature'),
    });
    res.status(200).json({ received: true });
  };
  router.post('/resend', express.raw({ type: '*/*', limit: '1mb' }), resend);
  return router;
}
