import type { RequestHandler } from 'express';
import type { AuditService } from '../audit/index.js';
import type { SettingsService } from '../institutions/settings.service.js';
import { createVerificationController } from './verification.controller.js';
import { verificationRoutes } from './verification.routes.js';
import { createVerificationService } from './verification.service.js';

export function createVerificationModule(deps: {
  authenticate: RequestHandler;
  audit: AuditService;
  settings: SettingsService;
}) {
  const service = createVerificationService({ audit: deps.audit, settings: deps.settings });
  return {
    router: verificationRoutes(createVerificationController(service), deps.authenticate),
    service,
  };
}
