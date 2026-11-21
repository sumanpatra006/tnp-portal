import { randomInt, randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { dropTenants } from '@tnp/db/testing';
import { afterAll, describe, expect, it } from 'vitest';
import {
  Browser,
  createTestApp,
  errorCode,
  PASSWORD,
  tokenIn,
  TURNSTILE_PASS,
} from '../../test/harness.js';

const { app, mailTo } = createTestApp();
const slugs: string[] = [];

afterAll(async () => {
  const rows = await unscopedPrisma.institution.findMany({ where: { slug: { in: slugs } } });
  await dropTenants(rows.map((r) => r.id));
});

/** A fresh client address each time, so no test shares another's hourly limit. */
const visitor = () =>
  new Browser(app, `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`);

const signupBody = (overrides: Record<string, unknown> = {}) => {
  const slug = `college-${randomUUID().slice(0, 8)}`;
  slugs.push(slug);
  return {
    collegeName: 'Demo Institute of Technology',
    slug,
    adminName: 'Sample Admin',
    email: `admin.${randomUUID()}@college.test`,
    password: PASSWORD,
    consent: true,
    turnstileToken: TURNSTILE_PASS,
    ...overrides,
  };
};

const signup = (browser: Browser, body: object) =>
  browser.send('post', '/api/v1/public/institutions', body);

describe('POST /public/institutions', () => {
  it('creates a trial college whose admin must verify email, then set up 2FA', async () => {
    const body = signupBody();
    const res = await signup(visitor(), body);

    expect(res.status).toBe(201);
    const institution = await unscopedPrisma.institution.findUniqueOrThrow({
      where: { slug: body.slug },
      include: { users: true },
    });
    const days = ((institution.trialEndsAt?.getTime() ?? 0) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30);
    expect(institution.users).toHaveLength(1);
    expect(institution.users[0]).toMatchObject({
      email: body.email,
      role: 'COLLEGE_ADMIN',
      status: 'ACTIVE',
      emailVerifiedAt: null,
    });
    expect(institution.users[0]?.consentAt).not.toBeNull();
    // No session until the email is verified.
    expect(res.headers['set-cookie']?.toString() ?? '').not.toContain('access_token');
    expect(
      await unscopedPrisma.auditLog.count({
        where: { institutionId: institution.id, action: 'institution.signup' },
      }),
    ).toBe(1);

    expect(
      await unscopedPrisma.placementPolicy.findUnique({ where: { institutionId: institution.id } }),
    ).toMatchObject({ maxOffers: 1, blockAfterAccept: true, allowUpgrade: true });
    expect(institution.onboardingCompletedAt).toBeNull();
    const subscription = await unscopedPrisma.subscription.findUniqueOrThrow({
      where: { institutionId: institution.id },
      include: { plan: true },
    });
    expect(subscription).toMatchObject({
      status: 'TRIALING',
      trialEndsAt: institution.trialEndsAt,
    });
    expect(subscription.plan.code).toBe('starter');

    // Signing in before verifying is refused, and sends a fresh link.
    const browser = new Browser(app);
    const early = await browser.login(body.email, body.slug);
    expect(early.status).toBe(403);
    expect(errorCode(early)).toBe('EMAIL_NOT_VERIFIED');

    const token = tokenIn(await mailTo(body.email));
    const confirm = await browser.send('post', '/api/v1/auth/verify-email/confirm', { token });
    expect(confirm.status).toBe(204);

    // Verified: signed in, but only 2FA setup is open until it is turned on.
    expect((await browser.login(body.email, body.slug)).status).toBe(200);
    const users = await browser.send('get', '/api/v1/users');
    expect(errorCode(users)).toBe('TWO_FACTOR_SETUP_REQUIRED');
    expect((await browser.send('post', '/api/v1/auth/2fa/setup')).status).toBe(200);
  });

  it('refuses a code another college already has', async () => {
    const first = signupBody();
    expect((await signup(visitor(), first)).status).toBe(201);

    const res = await signup(visitor(), signupBody({ slug: first.slug.toUpperCase() }));
    expect(res.status).toBe(409);
    expect(errorCode(res)).toBe('SLUG_TAKEN');
  });

  it('refuses reserved and malformed codes', async () => {
    for (const slug of ['admin', 'www', 'ab', 'bad--code', 'x'.repeat(41)]) {
      const res = await signup(visitor(), signupBody({ slug }));
      expect(res.status, slug).toBe(400);
      expect(errorCode(res)).toBe('VALIDATION_FAILED');
    }
    expect(await unscopedPrisma.institution.count({ where: { slug: 'admin' } })).toBe(0);
  });

  it('applies the staff password policy', async () => {
    const res = await signup(visitor(), signupBody({ password: 'short pass' }));
    expect(res.status).toBe(400);
    expect((res.body as { error: { details: { path: string }[] } }).error.details[0]?.path).toBe(
      'password',
    );
  });

  it('needs consent and a passing Turnstile check', async () => {
    const noConsent = await signup(visitor(), signupBody({ consent: false }));
    expect(errorCode(noConsent)).toBe('VALIDATION_FAILED');

    const body = signupBody({ turnstileToken: 'forged' });
    const bot = await signup(visitor(), body);
    expect(bot.status).toBe(400);
    expect(errorCode(bot)).toBe('BOT_CHECK_FAILED');
    expect(await unscopedPrisma.institution.count({ where: { slug: body.slug } })).toBe(0);
  });

  it('allows 5 sign-ups an hour from one address, then answers 429', async () => {
    const browser = visitor();
    for (let i = 0; i < 5; i++) expect((await signup(browser, signupBody())).status).toBe(201);

    const res = await signup(browser, signupBody());
    expect(res.status).toBe(429);
    expect(errorCode(res)).toBe('RATE_LIMITED');
  });
});
