import type { TokenService } from '../auth/token.service.js';
import { createBillingRepository } from './billing.repository.js';
import { createBillingService } from './billing.service.js';
import { readOnlyGuard, requireEntitlement } from './entitlements.middleware.js';

export function createBillingModule(deps: { tokens: Pick<TokenService, 'verifyAccess'> }) {
  const service = createBillingService({ repo: createBillingRepository() });
  return {
    service,
    readOnlyGuard: readOnlyGuard(deps.tokens, service),
    /** For feature routes: `requireEntitlement('exports')` after `authenticate`. */
    requireEntitlement: requireEntitlement(service),
  };
}
