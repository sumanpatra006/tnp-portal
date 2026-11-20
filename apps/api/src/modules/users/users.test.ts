import { randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { describe, expect, it } from 'vitest';
import {
  Browser,
  createTestApp,
  errorCode,
  tokenIn,
  useColleges,
  WEB_ORIGIN,
} from '../../test/harness.js';
import { hashToken } from '../auth/token.service.js';

const { app, mailTo } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();

const STAFF_PASSWORD = 'a long staff passphrase';

/** A signed-in college admin of `college`. */
async function adminOf(college: { id: string; slug: string }) {
  const admin = await makeUser(college.id, { role: 'COLLEGE_ADMIN', twoFactor: true });
  const browser = new Browser(app);
  await browser.signIn(admin, college.slug);
  return { admin, browser };
}

const invite = (browser: Browser, body: object) =>
  browser.send('post', '/api/v1/users/invites', body);
const newEmail = () => `${randomUUID()}@example.test`;

describe('staff invites', () => {
  it('invite → details → accept signs the new staff member in', async () => {
    const { admin, browser } = await adminOf(collegeA);
    const email = newEmail();
    const res = await invite(browser, { email, name: 'Sample Staff', role: 'TNP_STAFF' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ user: { email, role: 'TNP_STAFF', status: 'INVITED' } });

    const mail = await mailTo(email);
    expect(mail?.text).toContain(`${WEB_ORIGIN}/accept-invite?token=`);
    const token = tokenIn(mail);

    const invitee = new Browser(app);
    const details = await invitee.send('get', `/api/v1/auth/invites/${token}`);
    expect(details.body).toEqual({
      email,
      name: 'Sample Staff',
      institutionName: 'Isolation test',
    });

    const short = await invitee.send('post', `/api/v1/auth/invites/${token}/accept`, {
      password: 'only 11 chr',
    });
    expect(errorCode(short)).toBe('VALIDATION_FAILED');

    const accepted = await invitee.send('post', `/api/v1/auth/invites/${token}/accept`, {
      password: STAFF_PASSWORD,
    });
    expect(accepted.status).toBe(200);
    expect(accepted.body).toMatchObject({
      user: { email, role: 'TNP_STAFF', institutionId: collegeA.id },
    });
    expect((await invitee.send('get', '/api/v1/auth/me')).status).toBe(200);

    const stored = await unscopedPrisma.user.findFirstOrThrow({ where: { email } });
    expect(stored).toMatchObject({ status: 'ACTIVE', institutionId: collegeA.id });
    expect(stored.emailVerifiedAt).not.toBeNull();
    expect(
      await unscopedPrisma.auditLog.count({
        where: { actorId: admin.id, action: 'user.invite', entityId: stored.id },
      }),
    ).toBe(1);

    const reused = await new Browser(app).send('post', `/api/v1/auth/invites/${token}/accept`, {
      password: 'yet another passphrase',
    });
    expect(errorCode(reused)).toBe('INVALID_TOKEN');
    expect((await new Browser(app).login(email, collegeA.slug, STAFF_PASSWORD)).status).toBe(200);
  });

  it('rejects an expired invite', async () => {
    const { browser } = await adminOf(collegeA);
    const email = newEmail();
    await invite(browser, { email, name: 'Late Staff', role: 'TNP_OFFICER' });
    const token = tokenIn(await mailTo(email)) ?? '';
    await unscopedPrisma.verificationToken.update({
      where: { tokenHash: hashToken(token) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const invitee = new Browser(app);
    expect(errorCode(await invitee.send('get', `/api/v1/auth/invites/${token}`))).toBe(
      'INVALID_TOKEN',
    );
    const accept = await invitee.send('post', `/api/v1/auth/invites/${token}/accept`, {
      password: STAFF_PASSWORD,
    });
    expect(errorCode(accept)).toBe('INVALID_TOKEN');
  });

  it('only admins with staff:manage can invite, and only into staff roles', async () => {
    const officer = await makeUser(collegeA.id, { role: 'TNP_OFFICER', twoFactor: true });
    const browser = new Browser(app);
    await browser.signIn(officer, collegeA.slug);
    const forbidden = await invite(browser, { email: newEmail(), name: 'X', role: 'TNP_STAFF' });
    expect(errorCode(forbidden)).toBe('FORBIDDEN');

    const { browser: admin } = await adminOf(collegeA);
    for (const role of ['STUDENT', 'RECRUITER', 'SUPER_ADMIN']) {
      const res = await invite(admin, { email: newEmail(), name: 'X', role });
      expect(errorCode(res)).toBe('VALIDATION_FAILED');
    }
  });

  it('refuses an email that already has an account here, but not in another college', async () => {
    const { browser } = await adminOf(collegeA);
    const existing = await makeUser(collegeA.id);
    const dup = await invite(browser, { email: existing.email, name: 'Dup', role: 'TNP_STAFF' });
    expect(dup.status).toBe(409);

    const { browser: adminB } = await adminOf(collegeB);
    const other = await invite(adminB, { email: existing.email, name: 'Twin', role: 'TNP_STAFF' });
    expect(other.status).toBe(201);
    const twin = await unscopedPrisma.user.findFirstOrThrow({
      where: { email: existing.email, institutionId: collegeB.id },
    });
    expect(twin.status).toBe('INVITED');
  });

  it('rejects a body that tries to choose the institution', async () => {
    const { browser } = await adminOf(collegeA);
    const res = await invite(browser, {
      email: newEmail(),
      name: 'X',
      role: 'TNP_STAFF',
      institutionId: collegeB.id,
    });
    expect(errorCode(res)).toBe('VALIDATION_FAILED');
  });
});

describe('managing users', () => {
  it('lists only users of the admin’s own institution, page by page', async () => {
    const { browser } = await adminOf(collegeA);
    const outsider = await makeUser(collegeB.id);
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const res = await browser.send(
        'get',
        `/api/v1/users?limit=2${cursor ? `&cursor=${cursor}` : ''}`,
      );
      expect(res.status).toBe(200);
      const page = res.body as { data: Array<{ id: string }>; nextCursor: string | null };
      expect(page.data.length).toBeLessThanOrEqual(2);
      seen.push(...page.data.map((u) => u.id));
      cursor = page.nextCursor;
    } while (cursor);

    const own = await unscopedPrisma.user.count({ where: { institutionId: collegeA.id } });
    expect(seen).toHaveLength(own);
    expect(new Set(seen).size).toBe(own);
    expect(seen).not.toContain(outsider.id);
  });

  it('changes a role, ends that user’s sessions and audits it', async () => {
    const { admin, browser } = await adminOf(collegeA);
    const staff = await makeUser(collegeA.id, { role: 'TNP_STAFF' });
    const staffBrowser = new Browser(app);
    await staffBrowser.login(staff.email, collegeA.slug);

    const res = await browser.send('patch', `/api/v1/users/${staff.id}`, {
      role: 'TNP_OFFICER',
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ user: { id: staff.id, role: 'TNP_OFFICER' } });
    expect((await staffBrowser.send('post', '/api/v1/auth/refresh')).status).toBe(401);

    const audit = await unscopedPrisma.auditLog.findFirstOrThrow({
      where: { action: 'user.role_change', entityId: staff.id },
    });
    expect(audit).toMatchObject({
      actorId: admin.id,
      institutionId: collegeA.id,
      before: { role: 'TNP_STAFF' },
      after: { role: 'TNP_OFFICER' },
    });
  });

  it('suspends and restores a user', async () => {
    const { browser } = await adminOf(collegeA);
    const staff = await makeUser(collegeA.id, { role: 'TNP_STAFF' });
    const patch = (body: object) => browser.send('patch', `/api/v1/users/${staff.id}`, body);

    expect((await patch({ suspended: true })).body).toMatchObject({
      user: { status: 'SUSPENDED' },
    });
    expect((await new Browser(app).login(staff.email, collegeA.slug)).status).toBe(401);
    expect((await patch({ suspended: false })).body).toMatchObject({ user: { status: 'ACTIVE' } });
    expect((await new Browser(app).login(staff.email, collegeA.slug)).status).toBe(200);

    const actions = await unscopedPrisma.auditLog.findMany({
      where: { entityId: staff.id, action: { startsWith: 'user.' } },
      orderBy: { createdAt: 'asc' },
    });
    expect(actions.map((a) => a.action)).toEqual(['user.suspend', 'user.unsuspend']);
  });

  it('never lets an admin change or suspend themselves', async () => {
    const { admin, browser } = await adminOf(collegeA);
    for (const body of [{ role: 'TNP_STAFF' }, { suspended: true }]) {
      const res = await browser.send('patch', `/api/v1/users/${admin.id}`, body);
      expect(res.status).toBe(403);
    }
  });

  it('does not move students or recruiters into staff roles', async () => {
    const { browser } = await adminOf(collegeA);
    const student = await makeUser(collegeA.id, { role: 'STUDENT' });
    const res = await browser.send('patch', `/api/v1/users/${student.id}`, {
      role: 'COLLEGE_ADMIN',
    });
    expect(res.status).toBe(409);
  });

  it('cannot touch a user of another institution', async () => {
    const { browser } = await adminOf(collegeA);
    const outsider = await makeUser(collegeB.id, { role: 'TNP_STAFF' });
    const res = await browser.send('patch', `/api/v1/users/${outsider.id}`, {
      suspended: true,
    });
    expect(res.status).toBe(404);
    const after = await unscopedPrisma.user.findUniqueOrThrow({ where: { id: outsider.id } });
    expect(after.status).toBe('ACTIVE');
  });

  it('needs staff:manage', async () => {
    const staff = await makeUser(collegeA.id, { role: 'TNP_OFFICER', twoFactor: true });
    const browser = new Browser(app);
    await browser.signIn(staff, collegeA.slug);
    expect(errorCode(await browser.send('get', '/api/v1/users'))).toBe('FORBIDDEN');
    expect((await new Browser(app).send('get', '/api/v1/users')).status).toBe(401);
  });
});
