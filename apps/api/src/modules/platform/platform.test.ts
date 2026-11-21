import { unscopedPrisma } from '@tnp/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';

const { app } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();

let admin: Browser;
let adminUser: { id: string; name: string; email: string };
beforeAll(async () => {
  adminUser = await makeUser(null, { role: 'SUPER_ADMIN', twoFactor: true });
  admin = new Browser(app);
  await admin.signIn(adminUser);
});

/** The claims inside the access cookie. */
const claims = (browser: Browser) => {
  const token = browser.cookies.get('access_token') ?? '';
  return JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()) as {
    sub: string;
    imp?: string;
    iat: number;
    exp: number;
  };
};

describe('platform console', () => {
  it('lists institutions with plan, status and usage, and shows one with its staff', async () => {
    const staff = await makeUser(collegeA.id, { role: 'TNP_OFFICER', twoFactor: true });
    let found: { id: string; usage: { users: number }; plan: { code: string } | null } | undefined;
    let cursor: string | null = null;
    do {
      const page = await admin.send(
        'get',
        `/api/v1/platform/institutions?limit=100${cursor ? `&cursor=${cursor}` : ''}`,
      );
      expect(page.status).toBe(200);
      const body = page.body as { data: (typeof found & {})[]; nextCursor: string | null };
      found = body.data.find((i) => i.id === collegeA.id);
      cursor = found ? null : body.nextCursor;
    } while (cursor);
    expect(found).toMatchObject({ plan: { code: 'starter' } });
    expect(found?.usage.users).toBeGreaterThanOrEqual(1);

    const detail = await admin.send('get', `/api/v1/platform/institutions/${collegeA.id}`);
    expect((detail.body as { staff: { id: string }[] }).staff.map((s) => s.id)).toContain(staff.id);
  });

  it('is for the super admin only', async () => {
    const officer = new Browser(app);
    await officer.signIn(
      await makeUser(collegeA.id, { role: 'COLLEGE_ADMIN', twoFactor: true }),
      collegeA.slug,
    );
    expect((await officer.send('get', '/api/v1/platform/institutions')).status).toBe(403);
  });

  it('suspends a college, ending its sessions, and reactivates it, audited', async () => {
    const user = await makeUser(collegeB.id);
    const member = new Browser(app);
    await member.signIn(user, collegeB.slug);

    const suspended = await admin.send(
      'post',
      `/api/v1/platform/institutions/${collegeB.id}/suspend`,
    );
    expect(suspended.body).toMatchObject({ institution: { isActive: false } });
    expect((await member.send('post', '/api/v1/auth/refresh')).status).toBe(401);
    expect((await new Browser(app).login(user.email, collegeB.slug)).status).toBe(401);

    await admin.send('post', `/api/v1/platform/institutions/${collegeB.id}/reactivate`);
    expect((await new Browser(app).login(user.email, collegeB.slug)).status).toBe(200);
    const actions = await unscopedPrisma.auditLog.findMany({
      where: { institutionId: collegeB.id, actorId: adminUser.id },
      select: { action: true },
    });
    expect(actions.map((a) => a.action)).toEqual(
      expect.arrayContaining(['institution.suspend', 'institution.reactivate']),
    );
  });

  it('overrides the plan and status', async () => {
    const res = await admin.send('patch', `/api/v1/platform/institutions/${collegeB.id}/plan`, {
      planCode: 'enterprise',
      status: 'ACTIVE',
    });
    expect(res.body).toMatchObject({
      institution: { plan: { code: 'enterprise' }, subscriptionStatus: 'ACTIVE' },
    });
    const missing = await admin.send('patch', `/api/v1/platform/institutions/${collegeB.id}/plan`, {
      planCode: 'no-such-plan',
    });
    expect(missing.status).toBe(404);
    await admin.send('patch', `/api/v1/platform/institutions/${collegeB.id}/plan`, {
      planCode: 'starter',
    });
  });
});

describe('impersonation', () => {
  async function actingAs(role: 'TNP_STAFF' | 'COLLEGE_ADMIN' = 'TNP_STAFF') {
    const target = await makeUser(collegeA.id, { role, twoFactor: role === 'COLLEGE_ADMIN' });
    const support = new Browser(app);
    await support.signIn(adminUser);
    const refreshBefore = support.cookies.get('refresh_token');
    const res = await support.send('post', `/api/v1/platform/impersonate/${target.id}`);
    return { support, target, res, refreshBefore };
  }

  it('acts as the user for at most 30 minutes, without a refresh token', async () => {
    const { support, target, res, refreshBefore } = await actingAs();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ user: { id: target.id, impersonatedBy: adminUser.name } });

    const token = claims(support);
    expect(token).toMatchObject({ sub: target.id, imp: adminUser.id });
    expect(token.exp - token.iat).toBe(30 * 60);
    // No new refresh token: the cookie is still the admin's own.
    expect(support.cookies.get('refresh_token')).toBe(refreshBefore);

    // Refreshing can never extend it: it returns the admin, not the user.
    const refreshed = await support.send('post', '/api/v1/auth/refresh');
    expect(refreshed.body).toMatchObject({ user: { id: adminUser.id, role: 'SUPER_ADMIN' } });
    expect(claims(support).imp).toBeUndefined();
  });

  it('audits every request made as the user', async () => {
    const { support, target } = await actingAs();
    expect((await support.send('get', '/api/v1/auth/me')).body).toMatchObject({
      user: { id: target.id, impersonatedBy: adminUser.name },
    });
    await support.send('get', '/api/v1/users');

    const requests = await unscopedPrisma.auditLog.findMany({
      where: { action: 'impersonation.request', entityId: target.id, actorId: adminUser.id },
    });
    expect(requests.map((r) => (r.after as { path: string }).path)).toEqual(
      expect.arrayContaining(['/api/v1/auth/me', '/api/v1/users']),
    );
    expect(
      await unscopedPrisma.auditLog.count({
        where: { action: 'impersonation.start', entityId: target.id, actorId: adminUser.id },
      }),
    ).toBe(1);
  });

  it('cannot change 2FA, passwords or sessions', async () => {
    const { support } = await actingAs('COLLEGE_ADMIN');
    for (const [method, path, body] of [
      ['post', '/api/v1/auth/2fa/setup', undefined],
      ['post', '/api/v1/auth/2fa/enable', { code: '123456' }],
      ['post', '/api/v1/auth/2fa/disable', { password: 'x', code: '123456' }],
      ['get', '/api/v1/auth/sessions', undefined],
      ['post', '/api/v1/auth/logout-all', undefined],
    ] as const) {
      const res = await support.send(method, path, body);
      expect(res.status, path).toBe(403);
      expect(errorCode(res), path).toBe('IMPERSONATION_FORBIDDEN');
    }
    // Passwords change only through an emailed reset link, which only the user receives;
    // nothing a session can call sets one.
    const reset = await support.send('post', '/api/v1/auth/password/reset', {
      token: 'a'.repeat(43),
      password: 'a new password here',
    });
    expect(errorCode(reset)).toBe('INVALID_TOKEN');
  });

  it('cannot reach the platform console while acting as a user', async () => {
    const { support } = await actingAs();
    expect((await support.send('get', '/api/v1/platform/institutions')).status).toBe(403);
  });

  it('ends on request and returns to the admin, audited', async () => {
    const { support, target } = await actingAs();
    const res = await support.send('post', '/api/v1/auth/impersonation/end');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ user: { id: adminUser.id, impersonatedBy: null } });
    expect(
      await unscopedPrisma.auditLog.count({
        where: { action: 'impersonation.end', entityId: target.id, actorId: adminUser.id },
      }),
    ).toBe(1);
    // Not acting as anyone now.
    expect((await support.send('post', '/api/v1/auth/impersonation/end')).status).toBe(403);
  });

  it('refuses super admins, unknown users and inactive accounts', async () => {
    const other = await makeUser(null, { role: 'SUPER_ADMIN' });
    const invited = await makeUser(collegeA.id, { status: 'INVITED' });
    for (const id of [other.id, invited.id, 'cm000000000000000000000000']) {
      expect((await admin.send('post', `/api/v1/platform/impersonate/${id}`)).status, id).toBe(404);
    }
  });
});
