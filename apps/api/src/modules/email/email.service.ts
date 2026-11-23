import { randomUUID } from 'node:crypto';
import type { TenantPrisma } from '@tnp/db';
import {
  EMAIL_JOB_NAMES,
  mergeFields,
  type DeliveryEvent,
  type EmailJob,
  type SendCompanyEmailInput,
  type SendCompanyEmailResult,
} from '@tnp/shared';
import { z } from 'zod';
import type { EmailQueue } from '../../config/queue.js';
import { AppError } from '../../utils/AppError.js';
import type { AuditService } from '../audit/index.js';
import type { CompaniesService } from '../companies/index.js';
import type { DrivesService } from '../drives/index.js';
import type { UsersService } from '../users/users.service.js';
import { verifySvixSignature } from './svix.js';

type Actor = { id: string; institutionId: string | null };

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

/** A merged value stays on one line, so it cannot break the subject it is merged into. */
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();

/**
 * Email: T&P writing to a drive's company contacts, and Resend's delivery reports. The worker
 * sends, logs and updates the delivery status of every email.
 */
export function createEmailService(deps: {
  queue: EmailQueue;
  resendWebhookSecret?: string | undefined;
  drives: Pick<DrivesService, 'get'>;
  companies: Pick<CompaniesService, 'get'>;
  users: Pick<UsersService, 'contact'>;
  audit: Pick<AuditService, 'log'>;
  now?: () => Date;
}) {
  return {
    /**
     * Queues one email per chosen contact of the drive's company. The merge fields are filled,
     * and replies go to the T&P person who sent it.
     */
    async sendToCompany(
      db: TenantPrisma,
      actor: Actor,
      driveId: string,
      input: SendCompanyEmailInput,
    ): Promise<SendCompanyEmailResult> {
      const drive = await deps.drives.get(db, driveId);
      const company = await deps.companies.get(db, drive.company.id);
      const contacts = input.contactIds.map((id) => company.contacts.find((c) => c.id === id));
      if (contacts.some((c) => !c)) {
        const message = 'Choose contacts of this drive’s company.';
        throw new AppError('VALIDATION_FAILED', 400, message, [{ path: 'contactIds', message }]);
      }
      const sender = await deps.users.contact(db, actor.id);
      const values = { companyName: oneLine(company.name), driveTitle: oneLine(drive.title) };
      const subject = mergeFields(input.subject, values);
      const body = mergeFields(input.body, values);

      // Asking again sends again: each request has its own id, each contact its own job.
      const requestId = randomUUID();
      for (const contact of contacts) {
        if (!contact) continue;
        const job: EmailJob = {
          template: 'company-email',
          to: contact.email,
          institutionId: actor.institutionId,
          sentById: actor.id,
          replyTo: sender.email,
          data: {
            subject,
            body,
            institutionName: sender.institutionName,
            senderName: sender.name,
          },
        };
        await deps.queue.add(EMAIL_JOB_NAMES.send, job, `company-${requestId}-${contact.id}`);
      }
      await deps.audit.log({
        institutionId: actor.institutionId,
        actorId: actor.id,
        action: 'drive.email',
        entityType: 'Drive',
        entityId: driveId,
        after: { contactIds: input.contactIds, subject },
      });
      return { queued: input.contactIds.length };
    },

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
