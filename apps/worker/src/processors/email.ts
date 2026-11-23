import { randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import {
  deliveryEventSchema,
  EMAIL_FOR_NOTIFICATION,
  EMAIL_JOB_NAMES,
  emailData,
  isEmailTemplate,
  type EmailJob,
} from '@tnp/shared';
import type { Job, Queue } from 'bullmq';
import type { Logger } from 'pino';
import { renderEmail } from '../emails/templates.js';
import type { Sender } from '../mailer.js';
import type { Delivery } from './outbox.js';

const RETRY = { attempts: 5, backoff: { type: 'exponential', delay: 5_000 } } as const;
const THREE_DAYS_MS = 3 * 86_400_000;

/** Where emails are queued; `key` is the job id, so asking twice for the same email sends once. */
export type EmailQueue = { add: (job: EmailJob, key: string) => Promise<void> };

export const createEmailQueue = (queue: Queue): EmailQueue => ({
  async add(job, key) {
    await queue.add(EMAIL_JOB_NAMES.send, job, {
      jobId: key,
      ...RETRY,
      removeOnComplete: { age: 86_400 },
      removeOnFail: { age: 7 * 86_400 },
    });
  },
});

/**
 * Sends queued emails and records each in the delivery log, then applies the provider's delivery
 * reports. A retried job finds its log row by the job id and never sends twice; the log shows
 * FAILED only once the last try has failed.
 */
export function createEmailProcessor(deps: { sender: Sender; logger: Logger; now?: () => Date }) {
  const now = deps.now ?? (() => new Date());

  async function send(job: Job) {
    const raw = job.data as { template: string; data: unknown };
    if (!isEmailTemplate(raw.template)) throw new Error(`Unknown email template ${raw.template}`);
    const email = {
      ...(job.data as object),
      data: emailData[raw.template].parse(raw.data),
    } as EmailJob;

    const key = job.id ?? randomUUID();
    const existing = await unscopedPrisma.emailLog.findUnique({ where: { key } });
    if (existing && existing.status !== 'QUEUED') return;

    const { subject, html, text } = await renderEmail(email);
    const log =
      existing ??
      (await unscopedPrisma.emailLog.create({
        data: {
          key,
          institutionId: email.institutionId ?? null,
          to: [email.to],
          subject,
          template: email.template,
          sentById: email.sentById ?? null,
        },
      }));
    try {
      const sent = await deps.sender.send({
        to: email.to,
        subject,
        html,
        text,
        ...(email.replyTo ? { replyTo: email.replyTo } : {}),
      });
      await unscopedPrisma.emailLog.update({
        where: { id: log.id },
        data: { status: 'SENT', providerMessageId: sent.messageId, error: null },
      });
    } catch (err) {
      const last = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      await unscopedPrisma.emailLog.update({
        where: { id: log.id },
        data: {
          error: (err instanceof Error ? err.message : String(err)).slice(0, 500),
          ...(last ? { status: 'FAILED' as const } : {}),
        },
      });
      throw err;
    }
  }

  async function delivery(job: Job) {
    const event = deliveryEventSchema.parse(job.data);
    // The provider's id when we have it; otherwise the latest matching email we sent lately.
    let log = event.providerEmailId
      ? await unscopedPrisma.emailLog.findFirst({
          where: { providerMessageId: event.providerEmailId },
        })
      : null;
    if (!log && event.to.length > 0) {
      log = await unscopedPrisma.emailLog.findFirst({
        where: {
          status: { in: ['SENT', 'DELIVERED'] },
          to: { hasSome: event.to },
          ...(event.subject ? { subject: event.subject } : {}),
          createdAt: { gte: new Date(now().getTime() - THREE_DAYS_MS) },
        },
        orderBy: { createdAt: 'desc' },
      });
    }
    if (!log) {
      deps.logger.warn({ outcome: event.outcome }, 'delivery report for an unknown email');
      return;
    }
    // A bounce is final: a later "delivered" for the same email does not undo it.
    if (log.status === 'BOUNCED') return;
    await unscopedPrisma.emailLog.update({
      where: { id: log.id },
      data: {
        status: event.outcome,
        ...(event.providerEmailId && !log.providerMessageId
          ? { providerMessageId: event.providerEmailId }
          : {}),
      },
    });
  }

  return async (job: Job) => {
    if (job.name === EMAIL_JOB_NAMES.send) return send(job);
    if (job.name === EMAIL_JOB_NAMES.delivery) return delivery(job);
    deps.logger.warn({ jobName: job.name }, 'unknown email-queue job');
  };
}

/**
 * After the outbox stores notifications: queues an email for each one whose user wants it.
 * The job id comes from the outbox event, so a repeated poll cannot send twice.
 */
export function createNotificationEmailer(deps: {
  queue: EmailQueue;
  webOrigin: string;
  logger: Logger;
}) {
  return async (deliveries: Delivery[]) => {
    const wanted = deliveries.filter((d) => d.email);
    if (wanted.length === 0) return;
    const users = new Map(
      (
        await unscopedPrisma.user.findMany({
          where: { id: { in: wanted.map((d) => d.userId) }, status: 'ACTIVE' },
          select: { id: true, email: true, name: true },
        })
      ).map((u) => [u.id, u]),
    );
    for (const d of wanted) {
      const user = users.get(d.userId);
      if (!user) continue;
      const job = {
        template: EMAIL_FOR_NOTIFICATION[d.type],
        to: user.email,
        institutionId: d.institutionId,
        data: {
          name: user.name,
          title: d.title,
          body: d.body,
          url: new URL(d.link ?? '/', deps.webOrigin).href,
        },
      } as EmailJob;
      await deps.queue.add(job, `notify-${d.eventId}`).catch((err: unknown) => {
        deps.logger.error({ err, eventId: d.eventId }, 'notification email not queued');
      });
    }
  };
}
