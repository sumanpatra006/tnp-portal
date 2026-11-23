import { createHash } from 'node:crypto';
import { EMAIL_JOB_NAMES, type EmailJob } from '@tnp/shared';
import type { Logger } from 'pino';
import type { EmailQueue } from './queue.js';

export type Mail = EmailJob;
export type Mailer = { send: (mail: Mail) => Promise<void> };

/**
 * Hands the email to the worker, which renders, sends and logs it. The job id comes from the
 * content, so asking twice for the same email queues one.
 */
export function createMailer(queue: EmailQueue, logger: Logger): Mailer {
  return {
    // Never rejects: a mail failure is logged, not shown to the person who asked for it.
    async send(mail) {
      try {
        const key = createHash('sha256')
          .update(JSON.stringify([mail.template, mail.to, mail.data]))
          .digest('hex');
        await queue.add(EMAIL_JOB_NAMES.send, mail, `mail-${key}`);
      } catch (err) {
        logger.error({ err, template: mail.template }, 'mail not queued');
      }
    },
  };
}
