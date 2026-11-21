import type { RequestHandler } from 'express';
import type { BillingQueue } from '../../config/queue.js';
import type { Razorpay } from '../../config/razorpay.js';
import type { AuditService } from '../audit/index.js';
import type { TokenService } from '../auth/token.service.js';
import { createBillingController } from './billing.controller.js';
import { createBillingRepository } from './billing.repository.js';
import { billingRoutes, webhookRoutes } from './billing.routes.js';
import { createBillingService } from './billing.service.js';
import { readOnlyGuard, requireEntitlement } from './entitlements.middleware.js';

export function createBillingModule(deps: {
  tokens: Pick<TokenService, 'verifyAccess'>;
  authenticate: RequestHandler;
  razorpay: Razorpay;
  billingQueue: BillingQueue;
  audit: Pick<AuditService, 'log'>;
}) {
  const service = createBillingService({
    repo: createBillingRepository(),
    razorpay: deps.razorpay,
    queue: deps.billingQueue,
    audit: deps.audit,
  });
  const controller = createBillingController(service);
  return {
    service,
    router: billingRoutes(controller, deps.authenticate),
    /** Mounted by the app before the JSON parser: see webhookRoutes. */
    webhooks: webhookRoutes(controller),
    readOnlyGuard: readOnlyGuard(deps.tokens, service),
    /** For feature routes: `requireEntitlement('exports')` after `authenticate`. */
    requireEntitlement: requireEntitlement(service),
  };
}
