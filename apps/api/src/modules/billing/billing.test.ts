import { randomUUID } from 'node:crypto';
import { unscopedPrisma, type SubscriptionStatus } from '@tnp/db';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { errorHandler } from '../../middleware/errorHandler.js';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';
import { createBillingRepository } from './billing.repository.js';
import { createBillingService } from './billing.service.js';
import { requireEntitlement } from './entitlements.middleware.js';

const { app } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();

const DAY = 86_400_000;
const future = () => new Date(Date.now() + DAY);
const past = () => new Date(Date.now() - DAY);

const setSubscription = (
  institutionId: string,
  data: { status: SubscriptionStatus; trialEndsAt?: Date | null; currentPeriodEnd?: Date | null },
) =>
  unscopedPrisma.subscription.update({
    where: { institutionId },
    data: { trialEndsAt: null, currentPeriodEnd: null, ...data },
  });

let admin: Browser;
beforeAll(async () => {
  const user = await makeUser(collegeA.id, { role: 'COLLEGE_ADMIN', twoFactor: true });
  admin = new Browser(app);
  await admin.signIn(user, collegeA.slug);
});
afterAll(() => setSubscription(collegeA.id, { status: 'ACTIVE' }));

describe('read-only mode, for each subscription status', () => {
  it.each([
    ['ACTIVE', { status: 'ACTIVE' }, 200],
    ['PAST_DUE (grace period)', { status: 'PAST_DUE' }, 200],
    ['TRIALING, trial running', { status: 'TRIALING', trialEndsAt: future() }, 200],
    ['TRIALING, trial over', { status: 'TRIALING', trialEndsAt: past() }, 402],
    ['READ_ONLY', { status: 'READ_ONLY' }, 402],
    ['CANCELLED, paid period running', { status: 'CANCELLED', currentPeriodEnd: future() }, 200],
    ['CANCELLED, paid period over', { status: 'CANCELLED', currentPeriodEnd: past() }, 402],
  ] as const)('%s → changes answer %d', async (_, subscription, status) => {
    await setSubscription(collegeA.id, subscription);

    const change = await admin.send('patch', '/api/v1/institution', { cgpaScale: '10' });
    expect(change.status).toBe(status);
    if (status === 402) expect(errorCode(change)).toBe('SUBSCRIPTION_READ_ONLY');
    // Reading always works.
    expect((await admin.send('get', '/api/v1/institution')).status).toBe(200);
  });

  it('still lets a read-only college sign out and use public pages', async () => {
    await setSubscription(collegeA.id, { status: 'READ_ONLY' });
    const user = await makeUser(collegeA.id);
    const browser = new Browser(app);
    await browser.signIn(user, collegeA.slug);
    expect((await browser.send('post', '/api/v1/auth/logout-all')).status).toBe(204);
    // Another college is not affected.
    const other = new Browser(app);
    await other.signIn(
      await makeUser(collegeB.id, { role: 'COLLEGE_ADMIN', twoFactor: true }),
      collegeB.slug,
    );
    expect((await other.send('patch', '/api/v1/institution', { cgpaScale: '10' })).status).toBe(
      200,
    );
    await setSubscription(collegeA.id, { status: 'ACTIVE' });
  });
});

describe('requireEntitlement', () => {
  const planCode = `test-${randomUUID()}`;
  const entitle = requireEntitlement(
    createBillingService({
      repo: createBillingRepository(),
      razorpay: { webhookSecret: null, createSubscription: null },
      queue: { add: () => Promise.resolve() },
      audit: { log: () => Promise.resolve() },
    }),
  );
  const probe = (institutionId: string) => {
    const a = express();
    a.get(
      '/x',
      (req, _res, next) => {
        req.user = { id: 'u', role: 'TNP_OFFICER', institutionId };
        next();
      },
      entitle('exports'),
      (_req, res) => {
        res.json({ ok: true });
      },
    );
    a.use(errorHandler(false));
    return request(a).get('/x');
  };

  beforeAll(async () => {
    const plan = await unscopedPrisma.plan.create({
      data: {
        code: planCode,
        name: 'Test',
        limits: { maxStudents: null, maxStaff: null, maxDrivesPerYear: null, features: [] },
      },
    });
    await unscopedPrisma.subscription.update({
      where: { institutionId: collegeB.id },
      data: { planId: plan.id },
    });
  });
  afterAll(async () => {
    await unscopedPrisma.subscription.update({
      where: { institutionId: collegeB.id },
      data: { plan: { connect: { code: 'starter' } } },
    });
    await unscopedPrisma.plan.delete({ where: { code: planCode } });
  });

  it('allows a feature in the plan, and refuses one that is not', async () => {
    expect((await probe(collegeA.id)).status).toBe(200);
    const res = await probe(collegeB.id);
    expect(res.status).toBe(403);
    expect(errorCode(res)).toBe('FEATURE_NOT_IN_PLAN');
  });

  it('refuses every feature while read-only', async () => {
    await setSubscription(collegeA.id, { status: 'READ_ONLY' });
    expect((await probe(collegeA.id)).status).toBe(403);
    await setSubscription(collegeA.id, { status: 'ACTIVE' });
  });

  it('reads only the institution’s own subscription', async () => {
    const repo = createBillingRepository();
    expect((await repo.subscription(collegeA.id))?.institutionId).toBe(collegeA.id);
    expect((await repo.subscription(collegeB.id))?.plan.code).toBe(planCode);
  });
});
