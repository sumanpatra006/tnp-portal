import { EMAIL_JOB_NAMES, type DeliveryEvent } from '@tnp/shared';
import { z } from 'zod';
import type { EmailQueue } from '../../config/queue.js';
import { AppError } from '../../utils/AppError.js';
import { verifySvixSignature } from './svix.js';

const badSignature = () =>
  new AppError('WEBHOOK_SIGNATURE_INVALID', 400, 'The webhook signature is not valid.');

/** The parts of a Resend event that matter here; everything else is ignored. */
const resendEventSchema = z.object({
  type: z.string(),
  data: z
    .object({
      email_id: z.string().optional(),
      to: z.array(z.string()).optional(),
      subject: z.string().optional(),
    })
    .default({}),
});

const OUTCOMES: Record<string, DeliveryEvent['outcome']> = {
  'email.delivered': 'DELIVERED',
  'email.bounced': 'BOUNCED',
};

/** Resend's delivery reports: verified here, applied to the email log by the worker. */
export function createEmailService(deps: {
  queue: EmailQueue;
  resendWebhookSecret?: string | undefined;
  now?: () => Date;
}) {
  return {
    /**
     * Verifies a report and queues it once: a redelivered event has the same Svix id, which is
     * the job id. Events other than delivered and bounced are acknowledged and ignored.
     */
    async receiveResend(
      rawBody: Buffer,
      headers: { id?: string; timestamp?: string; signature?: string },
    ) {
      const secret = deps.resendWebhookSecret;
      if (!secret || !verifySvixSignature({ rawBody, ...headers, secret, now: deps.now?.() })) {
        throw badSignature();
      }
      let json: unknown;
      try {
        json = JSON.parse(rawBody.toString('utf8'));
      } catch {
        throw badSignature();
      }
      const parsed = resendEventSchema.safeParse(json);
      if (!parsed.success) {
        throw new AppError('VALIDATION_FAILED', 400, 'The webhook has no event type.');
      }
      const outcome = OUTCOMES[parsed.data.type];
      if (!outcome || !headers.id) return;
      const event: DeliveryEvent = {
        outcome,
        providerEmailId: parsed.data.data.email_id ?? null,
        to: parsed.data.data.to ?? [],
        subject: parsed.data.data.subject ?? null,
      };
      await deps.queue.add(EMAIL_JOB_NAMES.delivery, event, `resend-${headers.id}`);
    },
  };
}

export type EmailService = ReturnType<typeof createEmailService>;
