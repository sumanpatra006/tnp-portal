import type { CheckoutInput } from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { BillingService } from './billing.service.js';

const actor = (req: Request) => {
  if (!req.user) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return req.user;
};

export function createBillingController(service: BillingService) {
  return {
    overview: (async (req, res) => {
      const { institutionId } = actor(req);
      if (!institutionId) throw new AppError('FORBIDDEN', 403, 'You do not have access to this.');
      res.json(await service.overview(institutionId));
    }) satisfies RequestHandler,

    checkout: (async (req, res) => {
      const { planCode } = req.body as CheckoutInput;
      res.json(await service.checkout(actor(req), planCode, req.ip));
    }) satisfies RequestHandler,

    razorpayWebhook: (async (req, res) => {
      const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      await service.receiveRazorpayWebhook(
        raw,
        req.get('x-razorpay-signature'),
        req.get('x-razorpay-event-id'),
      );
      res.status(200).json({ received: true });
    }) satisfies RequestHandler,
  };
}

export type BillingController = ReturnType<typeof createBillingController>;
