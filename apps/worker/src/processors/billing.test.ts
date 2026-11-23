import { randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { createTestTenant, dropTenants } from '@tnp/db/testing';
import type { EmailJob } from '@tnp/shared';
import type { Job } from 'bullmq';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createBillingProcessor } from './billing.js';

const DAY = 86_400_000;
const mails: EmailJob[] = [];
let clock = new Date('2026-11-21T00:00:00Z');
const run = createBillingProcessor({
  email: {
    add: (mail) => {
      mails.push(mail);
      return Promise.resolve();
    },
  },
  logger: pino({ level: 'silent' }),
  webOrigin: 'http://localhost:3000',
  now: () => clock,
});

const job = (name: string, data: object = {}) => ({ id: randomUUID(), name, data }) as Job;

let institutionId = '';
const providerSubscriptionId = `sub_${randomUUID()}`;
const adminEmail = `admin.${randomUUID()}@college.test`;
const eventIds: string[] = [];

beforeAll(async () => {
  institutionId = await createTestTenant();
  await unscopedPrisma.subscription.update({
    where: { institutionId },
    data: { providerSubscriptionId },
  });
  await unscopedPrisma.user.createMany({
    data: [
      { institutionId, email: adminEmail, name: 'Admin', role: 'COLLEGE_ADMIN', status: 'ACTIVE' },
      {
        institutionId,
        email: `staff.${randomUUID()}@college.test`,
        name: 'Staff',
        role: 'TNP_STAFF',
        status: 'ACTIVE',
      },
    ],
  });
}, 30_000);
afterAll(async () => {
  await unscopedPrisma.webhookEvent.deleteMany({ where: { id: { in: eventIds } } });
  await dropTenants([institutionId]);
});

/** Stores a verified event, as the API does, and processes it. */
async function deliver(event: string, payload: object) {
  const stored = await unscopedPrisma.webhookEvent.create({
    data: {
      provider: 'razorpay',
      eventId: `evt_${randomUUID()}`,
      bodyHash: randomUUID(),
      type: event,
      payload: { event, payload },
    },
  });
  eventIds.push(stored.id);
  await run(job('razorpay-event', { webhookEventId: stored.id }));
  return stored.id;
}

const subscription = () =>
  unscopedPrisma.subscription.findUniqueOrThrow({ where: { institutionId } });
const unix = (d: Date) => Math.floor(d.getTime() / 1000);

describe('billing processor', () => {
  it('a failed payment starts the grace period and emails the admins only', async () => {
    const id = await deliver('payment.failed', {
      payment: {
        entity: {
          id: `pay_${randomUUID()}`,
          amount: 100,
          currency: 'INR',
          created_at: unix(clock),
          subscription_id: providerSubscriptionId,
        },
      },
    });
    expect(await subscription()).toMatchObject({ status: 'PAST_DUE', pastDueAt: clock });
    expect(mails.map((m) => m.to)).toEqual([adminEmail]);
    expect(mails[0]).toMatchObject({ template: 'dunning', data: { stage: 'PAST_DUE' } });

    // Processing the same stored event again changes nothing and sends nothing.
    await run(job('razorpay-event', { webhookEventId: id }));
    expect(mails).toHaveLength(1);
  });

  it('turns read-only only after the grace period, with an email', async () => {
    clock = new Date(clock.getTime() + 6 * DAY);
    await run(job('dunning'));
    expect((await subscription()).status).toBe('PAST_DUE');

    clock = new Date(clock.getTime() + 2 * DAY);
    await run(job('dunning'));
    expect((await subscription()).status).toBe('READ_ONLY');
    expect(mails.at(-1)).toMatchObject({ template: 'dunning', data: { stage: 'READ_ONLY' } });
    const sent = mails.length;
    await run(job('dunning'));
    expect(mails).toHaveLength(sent);
  });

  it('a charge reactivates, records the period and the invoice once', async () => {
    const start = clock;
    const end = new Date(clock.getTime() + 30 * DAY);
    const paymentId = `pay_${randomUUID()}`;
    const charged = {
      subscription: {
        entity: {
          id: providerSubscriptionId,
          plan_id: 'plan_unknown',
          current_start: unix(start),
          current_end: unix(end),
        },
      },
      payment: {
        entity: { id: paymentId, amount: 1_234_500, currency: 'INR', created_at: unix(start) },
      },
    };
    await deliver('subscription.charged', charged);
    // Razorpay retries deliveries with new event ids; the payment id keeps the invoice single.
    await deliver('subscription.charged', charged);

    expect(await subscription()).toMatchObject({
      status: 'ACTIVE',
      pastDueAt: null,
      currentPeriodEnd: new Date(unix(end) * 1000),
    });
    const invoices = await unscopedPrisma.invoice.findMany({ where: { institutionId } });
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({ amountPaise: 1_234_500, status: 'PAID' });
  });

  it('records a cancellation, and ignores events for unknown subscriptions', async () => {
    await deliver('subscription.cancelled', {
      subscription: { entity: { id: providerSubscriptionId } },
    });
    expect((await subscription()).status).toBe('CANCELLED');

    const id = await deliver('subscription.activated', {
      subscription: { entity: { id: 'sub_somebody_else' } },
    });
    expect((await subscription()).status).toBe('CANCELLED');
    const stored = await unscopedPrisma.webhookEvent.findUniqueOrThrow({ where: { id } });
    expect(stored.processedAt).not.toBeNull();
  });
});
