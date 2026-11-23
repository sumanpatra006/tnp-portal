import type { EmailQueue } from '../../config/queue.js';
import { emailWebhookRoutes } from './email.routes.js';
import { createEmailService } from './email.service.js';

export function createEmailModule(deps: {
  emailQueue: EmailQueue;
  resendWebhookSecret?: string | undefined;
}) {
  const service = createEmailService({
    queue: deps.emailQueue,
    resendWebhookSecret: deps.resendWebhookSecret,
  });
  return { service, webhooks: emailWebhookRoutes(service) };
}
