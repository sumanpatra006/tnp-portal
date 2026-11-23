import {
  idSchema,
  sendCompanyEmailResultSchema,
  sendCompanyEmailSchema,
  type SendCompanyEmailInput,
} from '@tnp/shared';
import express, { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/AppError.js';
import type { EmailService } from './email.service.js';

const params = z.object({ id: idSchema });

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

registry.registerPath({
  method: 'post',
  path: '/drives/{id}/email',
  tags: ['email'],
  summary:
    'Email some of the drive’s company contacts ({companyName} and {driveTitle} are filled in); replies go to the sender',
  security: [{ [cookieAuth.name]: [] }],
  request: { params, body: json(sendCompanyEmailSchema) },
  responses: {
    202: { description: 'Queued', ...json(sendCompanyEmailResultSchema) },
    ...errors(400, 401, 403, 404),
  },
});

const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};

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

/** T&P's email to a drive's company, mounted at the API root; needs email:send. */
export function emailRoutes(service: EmailService, authenticate: RequestHandler) {
  const router = Router();
  const send: RequestHandler = async (req, res) => {
    const { actor, db } = context(req);
    const result = await service.sendToCompany(
      db,
      actor,
      String(req.params.id),
      req.body as SendCompanyEmailInput,
    );
    res.status(202).json(result);
  };
  router.post(
    '/drives/:id/email',
    authenticate,
    tenantContext,
    authorize('email:send'),
    validate({ params, body: sendCompanyEmailSchema }),
    send,
  );
  return router;
}
