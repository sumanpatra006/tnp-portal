import type { RequestHandler } from 'express';
import { createAuditController } from './audit.controller.js';
import { auditRoutes } from './audit.routes.js';
import type { AuditService } from './audit.service.js';

export {
  auditRecord,
  createAuditService,
  type AuditEntry,
  type AuditService,
} from './audit.service.js';

export function createAuditModule(service: AuditService, authenticate: RequestHandler) {
  return { router: auditRoutes(createAuditController(service), authenticate) };
}
