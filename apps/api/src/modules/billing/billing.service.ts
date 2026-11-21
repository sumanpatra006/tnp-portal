import { createHash } from 'node:crypto';
import type { Prisma } from '@tnp/db';
import {
  accessMode,
  BILLING_JOB_NAMES,
  can,
  planLimitsSchema,
  type BillingOverview,
  type Feature,
} from '@tnp/shared';
import { z } from 'zod';
import type { BillingQueue } from '../../config/queue.js';
import { verifyWebhookSignature, type Razorpay } from '../../config/razorpay.js';
import { AppError } from '../../utils/AppError.js';
import type { AuditService } from '../audit/index.js';
import type { BillingRepository } from './billing.repository.js';

type Actor = { id: string; institutionId: string | null };

const iso = (d: Date | null) => d?.toISOString() ?? null;

/** Only what is needed to store the event; the worker reads the rest. */
const razorpayEventSchema = z.object({ event: z.string().min(1).max(100) });

const badSignature = () =>
  new AppError('WEBHOOK_SIGNATURE_INVALID', 400, 'The webhook signature is not valid.');

export function createBillingService({
  repo,
  razorpay,
  queue,
  audit,
  now = () => new Date(),
}: {
  repo: BillingRepository;
  razorpay: Razorpay;
  queue: BillingQueue;
  audit: Pick<AuditService, 'log'>;
  now?: () => Date;
}) {
  const load = async (institutionId: string) => {
    const row = await repo.subscription(institutionId);
    // Unreadable limits grant nothing, rather than everything.
    const limits = planLimitsSchema.safeParse(row?.plan.limits);
    return { subscription: row, limits: limits.success ? limits.data : null };
  };

  return {
    /** Read-only institutions keep their data visible but cannot change anything. */
    async isReadOnly(institutionId: string) {
      const { subscription } = await load(institutionId);
      return accessMode(subscription, now()) === 'read_only';
    },

    async can(institutionId: string, feature: Feature) {
      const { subscription, limits } = await load(institutionId);
      return can(subscription, limits, feature, now());
    },

    async overview(institutionId: string): Promise<BillingOverview> {
      const [subscription, invoices, plans] = await Promise.all([
        repo.subscription(institutionId),
        repo.invoices(institutionId),
        repo.plans(),
      ]);
      return {
        subscription: subscription && {
          status: subscription.status,
          planCode: subscription.plan.code,
          planName: subscription.plan.name,
          trialEndsAt: iso(subscription.trialEndsAt),
          currentPeriodEnd: iso(subscription.currentPeriodEnd),
          pastDueAt: iso(subscription.pastDueAt),
          readOnly: accessMode(subscription, now()) === 'read_only',
        },
        plans: plans.map((p) => ({
          code: p.code,
          name: p.name,
          available: Boolean(p.providerPlanId && razorpay.createSubscription),
        })),
        invoices: invoices.map((i) => ({
          id: i.id,
          amountPaise: i.amountPaise,
          currency: i.currency,
          status: i.status,
          issuedAt: i.issuedAt.toISOString(),
          paidAt: iso(i.paidAt),
        })),
      };
    },

    /**
     * Creates a Razorpay subscription and returns its hosted checkout page. Nothing changes here:
     * the plan becomes active only when Razorpay's signed webhook says so.
     */
    async checkout(actor: Actor, planCode: string, ip: string | undefined) {
      const institutionId = actor.institutionId;
      if (!institutionId) throw new AppError('FORBIDDEN', 403, 'You do not have access to this.');
      if (!razorpay.createSubscription) {
        throw new AppError('BILLING_NOT_CONFIGURED', 503, 'Payments are not set up yet.');
      }
      const plan = await repo.plan(planCode);
      if (!plan?.providerPlanId) {
        throw new AppError('PLAN_NOT_AVAILABLE', 409, 'This plan cannot be bought yet.');
      }
      const created = await razorpay.createSubscription(plan.providerPlanId, {
        institutionId,
        planCode,
      });
      await repo.setProviderSubscription(institutionId, created.id);
      await audit.log({
        institutionId,
        actorId: actor.id,
        action: 'billing.checkout',
        entityType: 'Subscription',
        entityId: created.id,
        after: { planCode },
        ip,
      });
      return { shortUrl: created.shortUrl };
    },

    /**
     * Verifies, stores once and queues a Razorpay webhook. A replayed event id changes nothing,
     * and a bad signature stores nothing.
     */
    async receiveRazorpayWebhook(
      rawBody: Buffer,
      signature: string | undefined,
      eventId: string | undefined,
    ) {
      const secret = razorpay.webhookSecret;
      if (!secret || !signature || !verifyWebhookSignature(rawBody, signature, secret)) {
        throw badSignature();
      }
      let payload: unknown;
      try {
        payload = JSON.parse(rawBody.toString('utf8'));
      } catch {
        throw badSignature();
      }
      const parsed = razorpayEventSchema.safeParse(payload);
      if (!parsed.success || !eventId) {
        throw new AppError('VALIDATION_FAILED', 400, 'The webhook is missing its event or id.');
      }
      const stored = await repo.recordWebhookEvent({
        provider: 'razorpay',
        eventId,
        bodyHash: createHash('sha256').update(rawBody).digest('hex'),
        type: parsed.data.event,
        payload: payload as Prisma.InputJsonValue,
      });
      if (!stored) return;
      await queue.add(
        BILLING_JOB_NAMES.razorpayEvent,
        { webhookEventId: stored.id },
        `razorpay-${stored.id}`,
      );
    },
  };
}

export type BillingService = ReturnType<typeof createBillingService>;
