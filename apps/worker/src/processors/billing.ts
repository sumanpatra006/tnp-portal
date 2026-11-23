import { forTenant, unscopedPrisma, type SubscriptionStatus } from '@tnp/db';
import { BILLING_JOB_NAMES, billingJobPayloadSchema, GRACE_DAYS, hasPermission } from '@tnp/shared';
import type { Job } from 'bullmq';
import type { Logger } from 'pino';
import { z } from 'zod';
import type { EmailQueue } from './email.js';

const DAY_MS = 86_400_000;

const unix = z
  .number()
  .int()
  .transform((s) => new Date(s * 1000));

/** The parts of a Razorpay webhook this processor reads; everything else is ignored. */
const razorpayEventSchema = z.object({
  event: z.string(),
  payload: z.object({
    subscription: z
      .object({
        entity: z.object({
          id: z.string(),
          plan_id: z.string().optional(),
          current_start: unix.nullish(),
          current_end: unix.nullish(),
        }),
      })
      .optional(),
    payment: z
      .object({
        entity: z.object({
          id: z.string(),
          amount: z.number().int(),
          currency: z.string(),
          created_at: unix,
          subscription_id: z.string().nullish(),
        }),
      })
      .optional(),
  }),
});
type RazorpayEvent = z.infer<typeof razorpayEventSchema>;

/**
 * Billing jobs. Razorpay events change a subscription only through here, after the API has
 * verified the signature and stored the event once; an event already processed is skipped.
 * Dunning: a failed payment starts a grace period (PAST_DUE); when it runs out the college turns
 * READ_ONLY. The admins get an email at each step.
 */
export function createBillingProcessor(deps: {
  email: EmailQueue;
  logger: Logger;
  webOrigin: string;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());
  const billingLink = new URL('/tnp/settings/billing', deps.webOrigin).href;

  const emailAdmins = async (institutionId: string, stage: 'PAST_DUE' | 'READ_ONLY') => {
    const staff = await forTenant(institutionId).user.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true, email: true, role: true },
    });
    const day = now().toISOString().slice(0, 10);
    for (const user of staff.filter((u) => hasPermission(u.role, 'institution:manage'))) {
      await deps.email.add(
        {
          template: 'dunning',
          to: user.email,
          institutionId,
          data: { stage, graceDays: GRACE_DAYS, url: billingLink },
        },
        `dunning-${stage}-${institutionId}-${user.id}-${day}`,
      );
    }
  };

  const pastDueMail = (institutionId: string) => emailAdmins(institutionId, 'PAST_DUE');

  async function applyEvent(event: RazorpayEvent) {
    const providerId =
      event.payload.subscription?.entity.id ?? event.payload.payment?.entity.subscription_id;
    if (!providerId) return;
    const subscription = await unscopedPrisma.subscription.findUnique({
      where: { providerSubscriptionId: providerId },
    });
    if (!subscription) {
      deps.logger.warn({ event: event.event }, 'webhook for an unknown subscription');
      return;
    }
    const db = forTenant(subscription.institutionId);
    const entity = event.payload.subscription?.entity;
    const period = {
      ...(entity?.current_start ? { currentPeriodStart: entity.current_start } : {}),
      ...(entity?.current_end ? { currentPeriodEnd: entity.current_end } : {}),
    };
    const set = (status: SubscriptionStatus, extra: object = {}) =>
      db.subscription.update({
        where: { id: subscription.id },
        data: { status, ...period, ...extra },
      });

    switch (event.event) {
      case 'subscription.activated':
      case 'subscription.charged': {
        const plan = entity?.plan_id
          ? await unscopedPrisma.plan.findUnique({ where: { providerPlanId: entity.plan_id } })
          : null;
        await set('ACTIVE', { pastDueAt: null, ...(plan ? { planId: plan.id } : {}) });
        const payment = event.payload.payment?.entity;
        if (payment) {
          await db.invoice.upsert({
            where: { providerInvoiceId: payment.id },
            update: {},
            create: {
              institutionId: subscription.institutionId,
              subscriptionId: subscription.id,
              providerInvoiceId: payment.id,
              amountPaise: payment.amount,
              currency: payment.currency,
              status: 'PAID',
              issuedAt: payment.created_at,
              paidAt: payment.created_at,
            },
          });
        }
        return;
      }
      case 'payment.failed':
      case 'subscription.halted':
        if (subscription.status === 'PAST_DUE' || subscription.status === 'READ_ONLY') return;
        await set('PAST_DUE', { pastDueAt: now() });
        await pastDueMail(subscription.institutionId);
        return;
      case 'subscription.cancelled':
        await set('CANCELLED');
        return;
      default:
        return;
    }
  }

  async function razorpayEvent(webhookEventId: string) {
    const stored = await unscopedPrisma.webhookEvent.findUnique({ where: { id: webhookEventId } });
    if (!stored || stored.processedAt) return;
    const parsed = razorpayEventSchema.safeParse(stored.payload);
    if (parsed.success) await applyEvent(parsed.data);
    else deps.logger.warn({ webhookEventId }, 'webhook payload not understood');
    await unscopedPrisma.webhookEvent.update({
      where: { id: webhookEventId },
      data: { processedAt: now() },
    });
  }

  /** Colleges whose grace period has run out become read-only. Safe to run any number of times. */
  async function dunning() {
    const due = await unscopedPrisma.subscription.findMany({
      where: {
        status: 'PAST_DUE',
        pastDueAt: { lte: new Date(now().getTime() - GRACE_DAYS * DAY_MS) },
      },
      select: { id: true, institutionId: true },
    });
    for (const { id, institutionId } of due) {
      const { count } = await forTenant(institutionId).subscription.updateMany({
        where: { id, status: 'PAST_DUE' },
        data: { status: 'READ_ONLY' },
      });
      if (count === 0) continue;
      await emailAdmins(institutionId, 'READ_ONLY');
    }
  }

  return async (job: Job): Promise<void> => {
    if (job.name === BILLING_JOB_NAMES.dunning) return dunning();
    if (job.name === BILLING_JOB_NAMES.razorpayEvent) {
      return razorpayEvent(billingJobPayloadSchema.parse(job.data).webhookEventId);
    }
    throw new Error(`Unknown billing job: ${job.name}`);
  };
}
