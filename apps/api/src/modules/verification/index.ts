import type { RequestHandler } from 'express';
import type { Logger } from 'pino';
import type { AuditService } from '../audit/index.js';
import type { SettingsService } from '../institutions/settings.service.js';
import { createVerificationController } from './verification.controller.js';
import { verificationRoutes } from './verification.routes.js';
import { createVerificationService } from './verification.service.js';

export function createVerificationModule(deps: {
  authenticate: RequestHandler;
  audit: AuditService;
  settings: SettingsService;
  logger: Logger;
}) {
  const service = createVerificationService({
    audit: deps.audit,
    settings: deps.settings,
    // Until the notification service exists, the intent is logged: ids only, never PII.
    notify: (n) =>
      deps.logger.info({ notification: n.type, userId: n.userId }, 'notification queued'),
  });
  return {
    router: verificationRoutes(createVerificationController(service), deps.authenticate),
    service,
  };
}
