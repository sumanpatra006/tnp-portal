import type { RequestHandler } from 'express';
import type { AuditService } from '../audit/index.js';
import type { AuthService } from '../auth/auth.service.js';
import { createPlatformController } from './platform.controller.js';
import { platformRoutes } from './platform.routes.js';
import { createPlatformService } from './platform.service.js';

export function createPlatformModule(deps: {
  authenticate: RequestHandler;
  audit: AuditService;
  auth: AuthService;
  isProduction: boolean;
}) {
  const service = createPlatformService(deps);
  return {
    router: platformRoutes(createPlatformController(service, deps.isProduction), deps.authenticate),
  };
}
