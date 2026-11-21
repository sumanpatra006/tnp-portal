import { Router } from 'express';
import type { Logger } from 'pino';
import type { Mailer } from './config/mailer.js';
import type { Turnstile } from './config/turnstile.js';
import type { SendCommand } from './middleware/rateLimit.js';
import { createAuditModule, createAuditService } from './modules/audit/index.js';
import { createAuthModule } from './modules/auth/index.js';
import { createInstitutionsModule } from './modules/institutions/index.js';
import { createLeadsModule } from './modules/leads/index.js';
import { createUsersModule } from './modules/users/index.js';
import type { TokenConfig } from './modules/auth/token.service.js';

export type ApiDeps = {
  isProduction: boolean;
  jwt: TokenConfig;
  totpEncryptionKey: Buffer;
  sendCommand: SendCommand;
  mailer: Mailer;
  turnstile: Turnstile;
  salesNotifyEmail: string;
  webOrigin: string;
  logger: Logger;
};

// Feature module routers are mounted here under /api/v1 as they are built.
export function apiRoutes(deps: ApiDeps): Router {
  const audit = createAuditService();
  const auth = createAuthModule({ ...deps, audit });
  const router = Router();
  router.use('/auth', auth.router);
  router.use('/users', createUsersModule({ ...auth, audit }).router);
  router.use('/audit', createAuditModule(audit, auth.authenticate).router);
  router.use('/public/leads', createLeadsModule(deps).router);
  router.use(
    '/public/institutions',
    createInstitutionsModule({ ...deps, account: auth.account }).publicRouter,
  );
  return router;
}
