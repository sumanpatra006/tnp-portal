import { randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { describe, expect, it } from 'vitest';
import {
  Browser,
  createTestApp,
  errorCode,
  tokenIn,
  urlIn,
  useColleges,
  WEB_ORIGIN,
} from '../../test/harness.js';
import { hashToken } from './token.service.js';

const { app, mailTo, mails } = createTestApp();
const { collegeA, makeUser } = useColleges();

const NEW_PASSWORD = 'a brand new passphrase';

describe('email verification', () => {
  it('emails a link that verifies the address once', async () => {
    const user = await makeUser(collegeA.id);
    const browser = new Browser(app);
    await browser.login(user.email, collegeA.slug);

    expect((await browser.send('post', '/api/v1/auth/verify-email/request')).status).toBe(202);
    const mail = await mailTo(user.email);
    expect(urlIn(mail)).toContain(`${WEB_ORIGIN}/verify-email?token=`);
    const token = tokenIn(mail);

    const anon = new Browser(app);
    const confirm = () => anon.send('post', '/api/v1/auth/verify-email/confirm', { token });
    expect((await confirm()).status).toBe(204);
    const after = await unscopedPrisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.emailVerifiedAt).not.toBeNull();

    const reused = await confirm();
    expect(reused.status).toBe(400);
    expect(errorCode(reused)).toBe('INVALID_TOKEN');
  });

  it('sends nothing to an address that is already verified', async () => {
    const user = await makeUser(collegeA.id, { emailVerifiedAt: new Date() });
    const browser = new Browser(app);
    await browser.login(user.email, collegeA.slug);
    expect((await browser.send('post', '/api/v1/auth/verify-email/request')).status).toBe(202);
    expect(await mailTo(user.email, 200)).toBeUndefined();
  });

  it('needs a signed-in user to request a link', async () => {
    expect((await new Browser(app).send('post', '/api/v1/auth/verify-email/request')).status).toBe(
      401,
    );
  });

  it('rejects an expired token', async () => {
    const user = await makeUser(collegeA.id);
    const browser = new Browser(app);
    await browser.login(user.email, collegeA.slug);
    await browser.send('post', '/api/v1/auth/verify-email/request');
    const token = tokenIn(await mailTo(user.email)) ?? '';
    await unscopedPrisma.verificationToken.update({
      where: { tokenHash: hashToken(token) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const res = await browser.send('post', '/api/v1/auth/verify-email/confirm', { token });
    expect(errorCode(res)).toBe('INVALID_TOKEN');
  });
});

describe('password reset', () => {
  const forgot = (email: string, institution?: string) =>
    new Browser(app).send('post', '/api/v1/auth/password/forgot', { email, institution });
  const reset = (token: string | undefined, password = NEW_PASSWORD) =>
    new Browser(app).send('post', '/api/v1/auth/password/reset', { token, password });

  it('answers 202 the same way whether or not the account exists', async () => {
    const user = await makeUser(collegeA.id);
    const known = await forgot(user.email, collegeA.slug);
    const unknown = await forgot(`${randomUUID()}@example.test`, collegeA.slug);
    const otherCollege = await forgot(user.email, 'no-such-college');
    for (const res of [known, unknown, otherCollege]) {
      expect(res.status).toBe(202);
      expect(res.text).toBe('');
    }
    expect(urlIn(await mailTo(user.email))).toContain(`${WEB_ORIGIN}/reset-password?token=`);
    expect(mails.filter((m) => m.to === user.email)).toHaveLength(1);
  });

  it('sets the new password, signs out every session, and works only once', async () => {
    const user = await makeUser(collegeA.id);
    const laptop = new Browser(app);
    await laptop.login(user.email, collegeA.slug);

    await forgot(user.email, collegeA.slug);
    const token = tokenIn(await mailTo(user.email));
    expect((await reset(token)).status).toBe(204);

    expect((await laptop.send('post', '/api/v1/auth/refresh')).status).toBe(401);
    expect((await new Browser(app).login(user.email, collegeA.slug)).status).toBe(401);
    expect((await new Browser(app).login(user.email, collegeA.slug, NEW_PASSWORD)).status).toBe(
      200,
    );
    expect(
      await unscopedPrisma.auditLog.count({
        where: { actorId: user.id, action: 'auth.password_reset' },
      }),
    ).toBe(1);

    const reused = await reset(token, 'yet another passphrase');
    expect(reused.status).toBe(400);
    expect(errorCode(reused)).toBe('INVALID_TOKEN');
  });

  it('rejects an expired token', async () => {
    const user = await makeUser(collegeA.id);
    await forgot(user.email, collegeA.slug);
    const token = tokenIn(await mailTo(user.email)) ?? '';
    await unscopedPrisma.verificationToken.update({
      where: { tokenHash: hashToken(token) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(errorCode(await reset(token))).toBe('INVALID_TOKEN');
  });

  it('applies the password policy and keeps the token usable after a refusal', async () => {
    const user = await makeUser(collegeA.id);
    await forgot(user.email, collegeA.slug);
    const token = tokenIn(await mailTo(user.email));

    for (const weak of ['short pw', 'password123', user.email.split('@')[0] ?? '']) {
      const res = await reset(token, weak);
      expect(res.status).toBe(400);
      expect(errorCode(res)).toBe('VALIDATION_FAILED');
    }
    expect((await reset(token)).status).toBe(204);
  });

  it('only the newest link works, and a reset link cannot verify an email', async () => {
    const user = await makeUser(collegeA.id);
    await forgot(user.email, collegeA.slug);
    const first = tokenIn(await mailTo(user.email));
    mails.length = 0;
    await forgot(user.email, collegeA.slug);
    const second = tokenIn(await mailTo(user.email));

    expect(errorCode(await reset(first))).toBe('INVALID_TOKEN');
    const asEmail = await new Browser(app).send('post', '/api/v1/auth/verify-email/confirm', {
      token: second,
    });
    expect(errorCode(asEmail)).toBe('INVALID_TOKEN');
    expect((await reset(second)).status).toBe(204);
  });

  it('sends nothing to suspended or not-yet-activated accounts', async () => {
    const suspended = await makeUser(collegeA.id, { status: 'SUSPENDED' });
    const invited = await makeUser(collegeA.id, { status: 'INVITED', passwordHash: null });
    await forgot(suspended.email, collegeA.slug);
    await forgot(invited.email, collegeA.slug);
    expect(await mailTo(suspended.email, 200)).toBeUndefined();
    expect(await mailTo(invited.email, 200)).toBeUndefined();
  });
});
