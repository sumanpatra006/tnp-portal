import type { RequestHandler } from 'express';
import type { EmailQueue } from '../../config/queue.js';
import type { AuditService } from '../audit/index.js';
import type { CompaniesService } from '../companies/index.js';
import type { DrivesService } from '../drives/index.js';
import type { UsersService } from '../users/users.service.js';
import { emailRoutes, emailWebhookRoutes } from './email.routes.js';
import { createEmailService } from './email.service.js';

export function createEmailModule(deps: {
  authenticate: RequestHandler;
  emailQueue: EmailQueue;
  resendWebhookSecret?: string | undefined;
  drives: DrivesService;
  companies: CompaniesService;
  users: UsersService;
  audit: AuditService;
}) {
  const service = createEmailService({
    queue: deps.emailQueue,
    resendWebhookSecret: deps.resendWebhookSecret,
    drives: deps.drives,
    companies: deps.companies,
    users: deps.users,
    audit: deps.audit,
  });
  return {
    service,
    router: emailRoutes(service, deps.authenticate),
    webhooks: emailWebhookRoutes(service),
  };
}
