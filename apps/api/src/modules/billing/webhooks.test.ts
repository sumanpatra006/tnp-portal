import { createHmac, randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Browser,
  createTestApp,
  errorCode,
  RAZORPAY_WEBHOOK_SECRET,
  useColleges,
} from '../../test/harness.js';

const { app, billingJobs, razorpaySubscriptions } = createTestApp();
const { collegeA, makeUser } = useColleges();
const eventIds: string[] = [];

afterAll(() =>
  unscopedPrisma.webhookEvent.deleteMany({
    where: { provider: 'razorpay', eventId: { in: eventIds } },
  }),
);

const sign = (body: string, secret = RAZORPAY_WEBHOOK_SECRET) =>
  createHmac('sha256', secret).update(body).digest('hex');

/** Razorpay's request: raw JSON, its signature and event id headers, no cookies or CSRF token. */
function deliver(body: string, eventId: string, signature = sign(body)) {
  eventIds.push(eventId);
  return request(app)
    .post('/api/v1/webhooks/razorpay')
    .set('content-type', 'application/json')
    .set('x-razorpay-signature', signature)
    .set('x-razorpay-event-id', eventId)
    .send(body);
}

const event = JSON.stringify({
  event: 'subscription.activated',
  payload: { subscription: { entity: { id: `sub_${randomUUID()}`, plan_id: 'plan_x' } } },
});
const stored = (eventId: string) =>
  unscopedPrisma.webhookEvent.count({ where: { provider: 'razorpay', eventId } });

describe('POST /webhooks/razorpay', () => {
  it('stores a signed event once and queues it; a replay is a no-op', async () => {
    const eventId = `evt_${randomUUID()}`;
    const first = await deliver(event, eventId);
    expect(first.status).toBe(200);
    const replay = await deliver(event, eventId);
    expect(replay.status).toBe(200);

    // The id header is not signed: the same signed body resent under a new id is a replay too.
    const resent = `evt_${randomUUID()}`;
    expect((await deliver(event, resent)).status).toBe(200);
    expect(await stored(resent)).toBe(0);

    expect(await stored(eventId)).toBe(1);
    const row = await unscopedPrisma.webhookEvent.findFirstOrThrow({ where: { eventId } });
    expect(row.type).toBe('subscription.activated');
    expect(billingJobs.filter((j) => j.payload.webhookEventId === row.id)).toEqual([
      { name: 'razorpay-event', payload: { webhookEventId: row.id }, jobId: `razorpay-${row.id}` },
    ]);
  });

  it('answers 400 and stores nothing for a bad or missing signature', async () => {
    for (const signature of [sign(event, 'some-other-secret-value'), sign(`${event} `), '', 'x']) {
      const eventId = `evt_${randomUUID()}`;
      const res = await deliver(event, eventId, signature);
      expect(res.status).toBe(400);
      expect(errorCode(res)).toBe('WEBHOOK_SIGNATURE_INVALID');
      expect(await stored(eventId)).toBe(0);
    }
  });

  it('refuses a signed body that is not an event', async () => {
    const body = JSON.stringify({ hello: 'world' });
    const eventId = `evt_${randomUUID()}`;
    expect((await deliver(body, eventId)).status).toBe(400);
    expect(await stored(eventId)).toBe(0);
  });
});

describe('billing for the college admin', () => {
  const planCode = `test-${randomUUID().slice(0, 8)}`;
  let admin: Browser;

  beforeAll(async () => {
    await unscopedPrisma.plan.create({
      data: {
        code: planCode,
        name: 'Test plan',
        providerPlanId: `plan_${randomUUID()}`,
        limits: { maxStudents: null, maxStaff: null, maxDrivesPerYear: null, features: [] },
      },
    });
    const user = await makeUser(collegeA.id, { role: 'COLLEGE_ADMIN', twoFactor: true });
    admin = new Browser(app);
    await admin.signIn(user, collegeA.slug);
  });
  afterAll(async () => {
    await unscopedPrisma.subscription.update({
      where: { institutionId: collegeA.id },
      data: { providerSubscriptionId: null, status: 'ACTIVE' },
    });
    await unscopedPrisma.plan.delete({ where: { code: planCode } });
  });

  it('shows the plan, the plans on sale and the invoices', async () => {
    const res = await admin.send('get', '/api/v1/billing');
    expect(res.status).toBe(200);
    const body = res.body as {
      subscription: { status: string; planCode: string; readOnly: boolean };
      plans: { code: string; available: boolean }[];
      invoices: unknown[];
    };
    expect(body.subscription).toMatchObject({
      status: 'ACTIVE',
      planCode: 'starter',
      readOnly: false,
    });
    expect(body.plans.find((p) => p.code === 'starter')?.available).toBe(false);
    expect(body.plans.find((p) => p.code === planCode)?.available).toBe(true);
    expect(body.invoices).toEqual([]);
  });

  it('refuses a plan that is not on sale', async () => {
    const res = await admin.send('post', '/api/v1/billing/checkout', { planCode: 'starter' });
    expect(res.status).toBe(409);
    expect(errorCode(res)).toBe('PLAN_NOT_AVAILABLE');
  });

  it('starts a Razorpay subscription without changing the plan, even when read-only', async () => {
    await unscopedPrisma.subscription.update({
      where: { institutionId: collegeA.id },
      data: { status: 'READ_ONLY' },
    });
    const res = await admin.send('post', '/api/v1/billing/checkout', { planCode });
    expect(res.status).toBe(200);
    expect((res.body as { shortUrl: string }).shortUrl).toMatch(/^https:\/\/rzp\.io\/i\//);
    expect(razorpaySubscriptions.at(-1)?.notes).toEqual({ institutionId: collegeA.id, planCode });

    const subscription = await unscopedPrisma.subscription.findUniqueOrThrow({
      where: { institutionId: collegeA.id },
      include: { plan: true },
    });
    // Only Razorpay's webhook activates anything.
    expect(subscription.status).toBe('READ_ONLY');
    expect(subscription.plan.code).toBe('starter');
    expect(subscription.providerSubscriptionId).toMatch(/^sub_test/);
    expect(
      await unscopedPrisma.auditLog.count({
        where: { institutionId: collegeA.id, action: 'billing.checkout' },
      }),
    ).toBe(1);
  });

  it('is for college admins only', async () => {
    const staff = new Browser(app);
    await staff.signIn(await makeUser(collegeA.id), collegeA.slug);
    expect((await staff.send('get', '/api/v1/billing')).status).toBe(403);
    expect((await staff.send('post', '/api/v1/billing/checkout', { planCode })).status).toBe(403);
  });
});
