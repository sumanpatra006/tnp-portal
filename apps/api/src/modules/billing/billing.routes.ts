import { billingOverviewSchema, checkoutResponseSchema, checkoutSchema } from '@tnp/shared';
import express, { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { BillingController } from './billing.controller.js';

const security = [{ [cookieAuth.name]: [] }];

registry.registerPath({
  method: 'get',
  path: '/billing',
  tags: ['billing'],
  summary: 'Current plan and status, the plans on sale, and invoices',
  security,
  responses: {
    200: { description: 'Billing', ...json(billingOverviewSchema) },
    ...errors(401, 403),
  },
});
registry.registerPath({
  method: 'post',
  path: '/billing/checkout',
  tags: ['billing'],
  summary: 'Start a Razorpay subscription; returns the hosted page. Activation is by webhook only.',
  security,
  request: { body: json(checkoutSchema) },
  responses: {
    200: { description: 'Checkout page', ...json(checkoutResponseSchema) },
    ...errors(400, 401, 403, 409),
    503: { description: 'Payments are not set up (BILLING_NOT_CONFIGURED)' },
  },
});
registry.registerPath({
  method: 'post',
  path: '/webhooks/razorpay',
  tags: ['billing'],
  summary: 'Razorpay webhook: HMAC-SHA256 signed raw body, deduplicated by event id',
  request: { body: json(z.object({ event: z.string() }).loose()) },
  responses: {
    200: { description: 'Received (also for a replayed event)' },
    ...errors(400),
  },
});

export function billingRoutes(c: BillingController, authenticate: RequestHandler) {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('institution:manage'));
  router.get('/', c.overview);
  router.post('/checkout', validate({ body: checkoutSchema }), c.checkout);
  return router;
}

/**
 * Mounted before the JSON parser and CSRF check: the signature covers the exact raw bytes, and
 * Razorpay has no CSRF token. The signature is the authentication.
 */
export function webhookRoutes(c: BillingController) {
  const router = Router();
  router.post('/razorpay', express.raw({ type: '*/*', limit: '1mb' }), c.razorpayWebhook);
  return router;
}
