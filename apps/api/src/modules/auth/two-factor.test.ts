import { randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { generate } from 'otplib';
import { describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, PASSWORD, useColleges } from '../../test/harness.js';

const { app } = createTestApp();
const { collegeA, makeUser } = useColleges();

/** A code for `stepsAhead` 30-second steps from now (the verifier accepts ±1 step). */
const codeFor = (secret: string, stepsAhead = 0) =>
  generate({ secret, epoch: Math.floor(Date.now() / 1000) + stepsAhead * 30 });

/** Signs a privileged user in, then sets up and enables 2FA through the API. */
async function enrolled(role: 'COLLEGE_ADMIN' | 'TNP_OFFICER' | 'TNP_STAFF' = 'COLLEGE_ADMIN') {
  const user = await makeUser(collegeA.id, { role });
  const browser = new Browser(app);
  await browser.login(user.email, collegeA.slug);
  const setup = await browser.send('post', '/api/v1/auth/2fa/setup');
  const { otpauthUrl } = setup.body as { otpauthUrl: string };
  const secret = new URL(otpauthUrl).searchParams.get('secret') ?? '';
  const enable = await browser.send('post', '/api/v1/auth/2fa/enable', {
    code: await codeFor(secret),
  });
  const { recoveryCodes } = enable.body as { recoveryCodes: string[] };
  return { user, browser, secret, recoveryCodes, setup, enable };
}

/** The password step of a sign-in; returns the challenge id. */
async function passwordStep(browser: Browser, email: string) {
  const res = await browser.login(email, collegeA.slug);
  return (res.body as { challengeId: string }).challengeId;
}

describe('two-factor setup and enforcement', () => {
  it('blocks a privileged user without 2FA everywhere except setup, until it is on', async () => {
    const admin = await makeUser(collegeA.id, { role: 'COLLEGE_ADMIN' });
    const browser = new Browser(app);
    expect((await browser.login(admin.email, collegeA.slug)).status).toBe(200);
    for (const path of ['/api/v1/auth/me', '/api/v1/users', '/api/v1/auth/sessions']) {
      expect(errorCode(await browser.send('get', path))).toBe('TWO_FACTOR_SETUP_REQUIRED');
    }

    const setup = await browser.send('post', '/api/v1/auth/2fa/setup');
    expect(setup.status).toBe(200);
    const { otpauthUrl, qrCode } = setup.body as { otpauthUrl: string; qrCode: string };
    expect(otpauthUrl).toMatch(/^otpauth:\/\/totp\/.+secret=[A-Z2-7]+/);
    expect(qrCode).toMatch(/^data:image\/png;base64,/);
    const secret = new URL(otpauthUrl).searchParams.get('secret') ?? '';

    const stored = await unscopedPrisma.user.findUniqueOrThrow({ where: { id: admin.id } });
    expect(stored.totpSecret).toMatch(/^v1\./);
    expect(stored.totpSecret).not.toContain(secret);
    expect(stored.totpEnabledAt).toBeNull();

    const wrong = await browser.send('post', '/api/v1/auth/2fa/enable', { code: '000000' });
    expect(errorCode(wrong)).toBe('INVALID_TWO_FACTOR_CODE');

    const enable = await browser.send('post', '/api/v1/auth/2fa/enable', {
      code: await codeFor(secret),
    });
    expect(enable.status).toBe(200);
    const { recoveryCodes } = enable.body as { recoveryCodes: string[] };
    expect(recoveryCodes).toHaveLength(10);
    expect(new Set(recoveryCodes).size).toBe(10);
    for (const code of recoveryCodes) expect(code).toMatch(/^[0-9a-f]{5}-[0-9a-f]{5}$/);

    expect((await browser.send('get', '/api/v1/auth/me')).status).toBe(200);
    expect((await browser.send('get', '/api/v1/users')).status).toBe(200);
    expect(
      await unscopedPrisma.auditLog.count({
        where: { actorId: admin.id, action: 'auth.2fa_enable' },
      }),
    ).toBe(1);
    expect(errorCode(await browser.send('post', '/api/v1/auth/2fa/setup'))).toBe('CONFLICT');
  });

  it('does not force 2FA on roles that do not need it, but lets them turn it on', async () => {
    const staff = await makeUser(collegeA.id, { role: 'TNP_STAFF' });
    const browser = new Browser(app);
    await browser.login(staff.email, collegeA.slug);
    expect((await browser.send('get', '/api/v1/auth/me')).status).toBe(200);

    const { enable } = await enrolled('TNP_STAFF');
    expect(enable.status).toBe(200);
  });

  it('cannot enable without setup first', async () => {
    const admin = await makeUser(collegeA.id, { role: 'COLLEGE_ADMIN' });
    const browser = new Browser(app);
    await browser.login(admin.email, collegeA.slug);
    const res = await browser.send('post', '/api/v1/auth/2fa/enable', { code: '123456' });
    expect(errorCode(res)).toBe('CONFLICT');
  });
});

describe('two-factor sign-in', () => {
  it('asks for the code, then signs in once with it', async () => {
    const { user, secret } = await enrolled();
    const browser = new Browser(app);
    const challengeId = await passwordStep(browser, user.email);
    expect(challengeId).toBeTruthy();
    expect(browser.cookies.has('access_token')).toBe(false);

    const wrong = await browser.send('post', '/api/v1/auth/2fa/challenge', {
      challengeId,
      code: '000000',
    });
    expect(errorCode(wrong)).toBe('INVALID_TWO_FACTOR_CODE');

    const ok = await browser.send('post', '/api/v1/auth/2fa/challenge', {
      challengeId,
      code: await codeFor(secret, 1),
    });
    expect(ok.status).toBe(200);
    expect((await browser.send('get', '/api/v1/auth/me')).status).toBe(200);
    const after = await unscopedPrisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.lastLoginAt).not.toBeNull();

    const again = await new Browser(app).send('post', '/api/v1/auth/2fa/challenge', {
      challengeId,
      code: await codeFor(secret, 1),
    });
    expect(errorCode(again)).toBe('UNAUTHENTICATED');
  });

  it('refuses a code that was already used (replay)', async () => {
    const { user, secret } = await enrolled();
    const code = await codeFor(secret, 1);
    const first = new Browser(app);
    const one = await first.send('post', '/api/v1/auth/2fa/challenge', {
      challengeId: await passwordStep(first, user.email),
      code,
    });
    expect(one.status).toBe(200);

    const second = new Browser(app);
    const replay = await second.send('post', '/api/v1/auth/2fa/challenge', {
      challengeId: await passwordStep(second, user.email),
      code,
    });
    expect(errorCode(replay)).toBe('INVALID_TWO_FACTOR_CODE');
  });

  it('accepts each recovery code once, and audits its use', async () => {
    const { user, recoveryCodes } = await enrolled();
    const [code = ''] = recoveryCodes;

    const first = new Browser(app);
    const ok = await first.send('post', '/api/v1/auth/2fa/challenge', {
      challengeId: await passwordStep(first, user.email),
      code: code.toUpperCase().replace('-', ''),
    });
    expect(ok.status).toBe(200);
    expect(
      await unscopedPrisma.auditLog.count({
        where: { actorId: user.id, action: 'auth.2fa_recovery_used' },
      }),
    ).toBe(1);

    const second = new Browser(app);
    const reused = await second.send('post', '/api/v1/auth/2fa/challenge', {
      challengeId: await passwordStep(second, user.email),
      code,
    });
    expect(errorCode(reused)).toBe('INVALID_TWO_FACTOR_CODE');
  });

  it('rejects an unknown or expired challenge', async () => {
    const res = await new Browser(app).send('post', '/api/v1/auth/2fa/challenge', {
      challengeId: `unknown-${randomUUID()}`,
      code: '123456',
    });
    expect(errorCode(res)).toBe('UNAUTHENTICATED');
  });
});

describe('turning two-factor off', () => {
  it('needs the password and a code, and sends privileged roles back to setup', async () => {
    const { user, browser, recoveryCodes } = await enrolled('COLLEGE_ADMIN');

    const badPassword = await browser.send('post', '/api/v1/auth/2fa/disable', {
      password: 'not the password',
      code: recoveryCodes[0],
    });
    expect(errorCode(badPassword)).toBe('INVALID_CREDENTIALS');
    const badCode = await browser.send('post', '/api/v1/auth/2fa/disable', {
      password: PASSWORD,
      code: '000000',
    });
    expect(errorCode(badCode)).toBe('INVALID_TWO_FACTOR_CODE');

    const off = await browser.send('post', '/api/v1/auth/2fa/disable', {
      password: PASSWORD,
      code: recoveryCodes[1],
    });
    expect(off.status).toBe(200);
    expect(errorCode(await browser.send('get', '/api/v1/auth/me'))).toBe(
      'TWO_FACTOR_SETUP_REQUIRED',
    );

    const stored = await unscopedPrisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored).toMatchObject({ totpSecret: null, totpEnabledAt: null });
    expect(await unscopedPrisma.recoveryCode.count({ where: { userId: user.id } })).toBe(0);
    expect(
      await unscopedPrisma.auditLog.count({
        where: { actorId: user.id, action: 'auth.2fa_disable' },
      }),
    ).toBe(1);
  });
});
