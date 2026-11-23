import { randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  Browser,
  createTestApp,
  errorCode,
  tokenIn,
  urlIn,
  useColleges,
  WEB_ORIGIN,
} from '../../test/harness.js';

const { app, mailTo } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();

const PASSWORD = 'my student passphrase';
const departments: Record<string, string> = {};

beforeAll(async () => {
  for (const college of [collegeA, collegeB]) {
    departments[college.id] = (
      await unscopedPrisma.department.create({
        data: { institutionId: college.id, code: 'CSE', name: 'Computer Science' },
      })
    ).id;
  }
});

/** A fresh allow-list row in `college`. The stored email uses capitals on purpose. */
async function allowlisted(college: { id: string }) {
  const local = `Student.${randomUUID()}`;
  return unscopedPrisma.studentAllowlist.create({
    data: {
      institutionId: college.id,
      regNo: `REG-${randomUUID().slice(0, 8).toUpperCase()}`,
      email: `${local}@Example.test`,
      name: 'Sample Student',
      departmentId: departments[college.id] ?? '',
      graduationYear: 2027,
    },
  });
}

const register = (browser: Browser, body: Record<string, unknown>) =>
  browser.send('post', '/api/v1/auth/register/student', {
    password: PASSWORD,
    consent: true,
    ...body,
  });

describe('student registration', () => {
  it('registers a student on the allow-list, signs them in and asks them to verify', async () => {
    const entry = await allowlisted(collegeA);
    const browser = new Browser(app);
    const email = entry.email.toLowerCase();
    const res = await register(browser, { institution: collegeA.slug, regNo: entry.regNo, email });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      user: { email, name: 'Sample Student', role: 'STUDENT', institutionId: collegeA.id },
    });
    expect((await browser.send('get', '/api/v1/auth/me')).status).toBe(200);

    const user = await unscopedPrisma.user.findFirstOrThrow({
      where: { email, institutionId: collegeA.id },
    });
    expect(user).toMatchObject({ status: 'ACTIVE', emailVerifiedAt: null });
    expect(user.consentAt).not.toBeNull();
    const claimed = await unscopedPrisma.studentAllowlist.findUniqueOrThrow({
      where: { id: entry.id },
    });
    expect(claimed.claimedAt).not.toBeNull();
    // The profile starts from the allow-list row, so the student can begin filling it in.
    const profile = await unscopedPrisma.studentProfile.findUniqueOrThrow({
      where: { userId: user.id },
    });
    expect(profile).toMatchObject({
      institutionId: collegeA.id,
      regNo: entry.regNo,
      departmentId: entry.departmentId,
      graduationYear: 2027,
      verificationStatus: 'DRAFT',
    });
    const page = await browser.send('get', '/api/v1/me/profile');
    expect(page.status).toBe(200);

    const mail = await mailTo(email);
    expect(urlIn(mail)).toContain(`${WEB_ORIGIN}/verify-email?token=`);
    const confirm = await new Browser(app).send('post', '/api/v1/auth/verify-email/confirm', {
      token: tokenIn(mail),
    });
    expect(confirm.status).toBe(204);
  });

  it('matches the email in any letter case but the reg no exactly', async () => {
    const entry = await allowlisted(collegeA);
    const lowerReg = await register(new Browser(app), {
      institution: collegeA.slug,
      regNo: entry.regNo.toLowerCase(),
      email: entry.email,
    });
    expect(errorCode(lowerReg)).toBe('REGISTRATION_NOT_ALLOWED');

    const shouting = await register(new Browser(app), {
      institution: collegeA.slug,
      regNo: entry.regNo,
      email: entry.email.toUpperCase(),
    });
    expect(shouting.status).toBe(201);
  });

  it('answers every refusal with the same REGISTRATION_NOT_ALLOWED body', async () => {
    const entry = await allowlisted(collegeA);
    const other = await allowlisted(collegeA);
    const staff = await makeUser(collegeA.id);
    const staffEntry = await unscopedPrisma.studentAllowlist.create({
      data: {
        institutionId: collegeA.id,
        regNo: `REG-${randomUUID().slice(0, 8)}`,
        email: staff.email,
        name: 'Staff Twin',
        departmentId: departments[collegeA.id] ?? '',
        graduationYear: 2027,
      },
    });

    const attempts = [
      // Not on the list at all.
      { institution: collegeA.slug, regNo: 'NOPE-1', email: `${randomUUID()}@example.test` },
      // Reg no and email from two different rows.
      { institution: collegeA.slug, regNo: entry.regNo, email: other.email },
      // On the list of another institution.
      { institution: collegeB.slug, regNo: entry.regNo, email: entry.email },
      // Unknown institution.
      { institution: 'no-such-college', regNo: entry.regNo, email: entry.email },
      // The email already has an account there.
      { institution: collegeA.slug, regNo: staffEntry.regNo, email: staff.email },
    ];
    const responses = [];
    for (const body of attempts) responses.push(await register(new Browser(app), body));
    for (const res of responses) {
      expect(res.status).toBe(403);
      expect(res.body).toEqual(responses[0]?.body);
    }
    expect(errorCode(responses[0] as (typeof responses)[number])).toBe('REGISTRATION_NOT_ALLOWED');
  });

  it('cannot claim an allow-list row twice', async () => {
    const entry = await allowlisted(collegeA);
    const body = { institution: collegeA.slug, regNo: entry.regNo, email: entry.email };
    expect((await register(new Browser(app), body)).status).toBe(201);
    const again = await register(new Browser(app), { ...body, password: 'another passphrase' });
    expect(errorCode(again)).toBe('REGISTRATION_NOT_ALLOWED');
  });

  it('only one of two simultaneous registrations for the same row succeeds', async () => {
    const entry = await allowlisted(collegeA);
    const body = { institution: collegeA.slug, regNo: entry.regNo, email: entry.email };
    const results = await Promise.all([
      register(new Browser(app), body),
      register(new Browser(app), body),
    ]);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(
      await unscopedPrisma.user.count({
        where: { institutionId: collegeA.id, email: entry.email.toLowerCase() },
      }),
    ).toBe(1);
  });

  it('needs explicit consent and a policy-compliant password, and claims nothing otherwise', async () => {
    const entry = await allowlisted(collegeA);
    const body = { institution: collegeA.slug, regNo: entry.regNo, email: entry.email };
    expect(errorCode(await register(new Browser(app), { ...body, consent: false }))).toBe(
      'VALIDATION_FAILED',
    );
    const { consent: _, ...withoutConsent } = { ...body, consent: true };
    const noConsent = await new Browser(app).send('post', '/api/v1/auth/register/student', {
      ...withoutConsent,
      password: PASSWORD,
    });
    expect(errorCode(noConsent)).toBe('VALIDATION_FAILED');
    expect(errorCode(await register(new Browser(app), { ...body, password: 'password1' }))).toBe(
      'VALIDATION_FAILED',
    );

    const row = await unscopedPrisma.studentAllowlist.findUniqueOrThrow({
      where: { id: entry.id },
    });
    expect(row.claimedAt).toBeNull();
  });

  it('is rate limited', async () => {
    const browser = new Browser(app);
    const body = {
      institution: collegeA.slug,
      regNo: 'NOPE-2',
      email: `${randomUUID()}@example.test`,
    };
    for (let i = 0; i < 5; i += 1) expect((await register(browser, body)).status).toBe(403);
    expect((await register(browser, body)).status).toBe(429);
  });
});
