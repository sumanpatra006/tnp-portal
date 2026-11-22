import { randomUUID } from 'node:crypto';
import { unscopedPrisma, type DriveStatus, type Prisma } from '@tnp/db';
import { expectTenantIsolation } from '@tnp/db/testing';
import type { EligibilityRules, MyApplicationDto } from '@tnp/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';
import { createApplicationsRepository } from './applications.repository.js';

const { app, resumeJobs } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();
const A = '/api/v1/me/applications';
const DAY = 86_400_000;

type College = { id: string; slug: string };
const ids = { dept: new Map<string, string>(), company: new Map<string, string>() };

beforeAll(async () => {
  for (const college of [collegeA, collegeB]) {
    await unscopedPrisma.placementPolicy.create({ data: { institutionId: college.id } });
    const d = await unscopedPrisma.department.create({
      data: { institutionId: college.id, code: 'CSE', name: 'CSE' },
    });
    ids.dept.set(college.id, d.id);
    const c = await unscopedPrisma.company.create({
      data: { institutionId: college.id, name: 'Apply Co', createdById: 'seed' },
    });
    ids.company.set(college.id, c.id);
  }
});

/** A drive with one role; returns the role's id. */
async function role(
  college: College,
  status: DriveStatus = 'REGISTRATION_OPEN',
  eligibility: EligibilityRules = {},
  closesInDays = 3,
) {
  const drive = await unscopedPrisma.drive.create({
    data: {
      institutionId: college.id,
      companyId: ids.company.get(college.id) ?? '',
      title: `Drive ${randomUUID().slice(0, 6)}`,
      description: 'Apply test.',
      type: 'FULL_TIME',
      mode: 'ON_CAMPUS',
      status,
      eligibility: eligibility,
      registrationOpensAt: new Date(Date.now() - DAY),
      registrationClosesAt: new Date(Date.now() + closesInDays * DAY),
      createdById: 'seed',
      jobProfiles: {
        create: [{ institutionId: college.id, title: 'Engineer', ctcPaise: 120_000_000 }],
      },
    },
    include: { jobProfiles: true },
  });
  return { driveId: drive.id, jobProfileId: drive.jobProfiles[0]?.id ?? '' };
}

/** A signed-in student, verified unless told otherwise. */
async function student(
  college: College,
  { verified = true, emailVerified = true, cgpa = '8.00' } = {},
) {
  const user = await makeUser(college.id, { role: 'STUDENT' });
  await unscopedPrisma.user.update({
    where: { id: user.id },
    data: { emailVerifiedAt: emailVerified ? new Date() : null },
  });
  const profile = await unscopedPrisma.studentProfile.create({
    data: {
      institutionId: college.id,
      userId: user.id,
      regNo: `R-${randomUUID().slice(0, 8)}`,
      departmentId: ids.dept.get(college.id) ?? '',
      graduationYear: 2027,
      cgpa,
      verificationStatus: verified ? 'VERIFIED' : 'SUBMITTED',
    },
  });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  const apply = (jobProfileId: string, key: string = randomUUID()) =>
    browser.send('post', A, { jobProfileId }, { 'Idempotency-Key': key });
  return { browser, profile, user, apply };
}

const application = (res: { body: unknown }) =>
  (res.body as { application: MyApplicationDto }).application;

describe('apply', () => {
  it('creates the application, its first event and a snapshot, and renders the resume', async () => {
    const { apply, profile, user } = await student(collegeA);
    const { jobProfileId, driveId } = await role(collegeA);
    const res = await apply(jobProfileId);
    expect(res.status).toBe(201);
    const a = application(res);
    expect(a).toMatchObject({
      status: 'APPLIED',
      drive: { id: driveId, status: 'REGISTRATION_OPEN', company: { name: 'Apply Co' } },
      jobProfile: { id: jobProfileId, title: 'Engineer', ctcPaise: 120_000_000 },
      events: [{ event: 'APPLY', fromStatus: null, toStatus: 'APPLIED' }],
      canWithdraw: true,
    });

    const snapshot = await unscopedPrisma.resumeSnapshot.findUniqueOrThrow({
      where: { applicationId: a.id },
      include: { resumeFile: true },
    });
    expect(snapshot.profileData).toMatchObject({ id: profile.id, cgpa: 8 });
    expect(snapshot.resumeFile.studentId).toBe(profile.id);
    expect(resumeJobs.some((j) => j.payload.resumeFileId === snapshot.resumeFileId)).toBe(true);
    const event = await unscopedPrisma.applicationEvent.findFirstOrThrow({
      where: { applicationId: a.id },
    });
    expect(event.actorId).toBe(user.id);
  });

  it('answers a repeated Idempotency-Key with the first response, once', async () => {
    const { apply, profile } = await student(collegeA);
    const { jobProfileId } = await role(collegeA);
    const key = randomUUID();
    const first = await apply(jobProfileId, key);
    const again = await apply(jobProfileId, key);
    expect(again.status).toBe(201);
    expect(again.body).toEqual(first.body);
    expect(await unscopedPrisma.application.count({ where: { studentId: profile.id } })).toBe(1);

    const other = await role(collegeA);
    const reused = await apply(other.jobProfileId, key);
    expect(reused.status).toBe(422);
    expect(errorCode(reused)).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('creates exactly one application from 20 identical requests at once', async () => {
    const { apply, profile } = await student(collegeA);
    const { jobProfileId } = await role(collegeA);
    const key = randomUUID();
    const responses = await Promise.all(Array.from({ length: 20 }, () => apply(jobProfileId, key)));
    expect(responses.map((r) => r.status)).toEqual(Array(20).fill(201));
    expect(new Set(responses.map((r) => application(r).id)).size).toBe(1);
    expect(await unscopedPrisma.application.count({ where: { studentId: profile.id } })).toBe(1);
  });

  it('refuses a second application to the same role, even under a new key', async () => {
    const { apply, profile } = await student(collegeA);
    const { jobProfileId } = await role(collegeA);
    const responses = await Promise.all(Array.from({ length: 10 }, () => apply(jobProfileId)));
    const codes = responses.map((r) => (r.status === 201 ? 'CREATED' : errorCode(r)));
    expect(codes.filter((c) => c === 'CREATED')).toHaveLength(1);
    expect(codes.filter((c) => c === 'ALREADY_APPLIED')).toHaveLength(9);
    expect(await unscopedPrisma.application.count({ where: { studentId: profile.id } })).toBe(1);
  });

  it('needs an Idempotency-Key', async () => {
    const { browser } = await student(collegeA);
    const { jobProfileId } = await role(collegeA);
    const res = await browser.send('post', A, { jobProfileId });
    expect(res.status).toBe(400);
    expect(errorCode(res)).toBe('VALIDATION_FAILED');
  });

  it('refuses an ineligible student with every reason', async () => {
    const { apply } = await student(collegeA, { cgpa: '6.50' });
    const { jobProfileId } = await role(collegeA, 'REGISTRATION_OPEN', {
      minCgpa: 7,
      graduationYears: [2026],
    });
    const res = await apply(jobProfileId);
    expect(res.status).toBe(422);
    expect(errorCode(res)).toBe('NOT_ELIGIBLE');
    const details = (res.body as { error: { details: { reasons: { code: string }[] } } }).error
      .details;
    expect(details.reasons.map((r) => r.code)).toEqual(['CGPA_TOO_LOW', 'BATCH_NOT_ALLOWED']);
  });

  it('applies the placement policy to offers already accepted', async () => {
    const { apply, profile } = await student(collegeA);
    // The default policy allows one offer.
    await unscopedPrisma.studentProfile.update({
      where: { id: profile.id },
      data: { placementStatus: 'PLACED', acceptedOfferCount: 1, bestAcceptedCtcPaise: 60_000_000 },
    });
    const res = await apply((await role(collegeA)).jobProfileId);
    expect(errorCode(res)).toBe('NOT_ELIGIBLE');
    const details = (res.body as { error: { details: { reasons: { code: string }[] } } }).error
      .details;
    expect(details.reasons.map((r) => r.code)).toContain('OFFER_LIMIT_REACHED');
  });

  it('needs a verified profile and email', async () => {
    const { jobProfileId } = await role(collegeA);
    const unverified = await student(collegeA, { verified: false });
    expect(errorCode(await unverified.apply(jobProfileId))).toBe('PROFILE_NOT_VERIFIED');
    const noEmail = await student(collegeA, { emailVerified: false });
    expect(errorCode(await noEmail.apply(jobProfileId))).toBe('EMAIL_NOT_VERIFIED');
  });

  it('applies only while registration is open', async () => {
    const { apply } = await student(collegeA);
    for (const status of ['PUBLISHED', 'REGISTRATION_CLOSED', 'IN_PROGRESS'] as const) {
      expect(errorCode(await apply((await role(collegeA, status)).jobProfileId)), status).toBe(
        'DRIVE_CLOSED',
      );
    }
    const pastDeadline = await role(collegeA, 'REGISTRATION_OPEN', {}, -1);
    expect(errorCode(await apply(pastDeadline.jobProfileId))).toBe('DRIVE_CLOSED');
    for (const status of ['DRAFT', 'CANCELLED'] as const) {
      expect((await apply((await role(collegeA, status)).jobProfileId)).status).toBe(404);
    }
  });

  it('cannot reach another college’s drives', async () => {
    const { apply } = await student(collegeB);
    const { jobProfileId } = await role(collegeA);
    expect((await apply(jobProfileId)).status).toBe(404);
  });

  it('is for students only', async () => {
    const staff = await makeUser(collegeA.id, { role: 'TNP_STAFF' });
    const browser = new Browser(app);
    await browser.signIn(staff, collegeA.slug);
    const res = await browser.send(
      'post',
      A,
      { jobProfileId: 'x' },
      { 'Idempotency-Key': 'abcdefgh' },
    );
    expect(errorCode(res)).toBe('FORBIDDEN');
  });
});

describe('withdraw and list', () => {
  it('withdraws while registration is open, once', async () => {
    const { apply, browser } = await student(collegeA);
    const { jobProfileId } = await role(collegeA);
    const { id } = application(await apply(jobProfileId));
    const res = await browser.send('post', `${A}/${id}/withdraw`);
    expect(res.status).toBe(200);
    expect(application(res)).toMatchObject({
      status: 'WITHDRAWN',
      canWithdraw: false,
      events: [
        { event: 'APPLY' },
        { event: 'WITHDRAW', fromStatus: 'APPLIED', toStatus: 'WITHDRAWN' },
      ],
    });
    expect(application(res).withdrawnAt).not.toBeNull();
    expect(errorCode(await browser.send('post', `${A}/${id}/withdraw`))).toBe('INVALID_TRANSITION');
  });

  it('cannot withdraw after registration closes, or someone else’s application', async () => {
    const { apply, browser } = await student(collegeA);
    const { jobProfileId, driveId } = await role(collegeA);
    const { id } = application(await apply(jobProfileId));
    const other = await student(collegeA);
    expect((await other.browser.send('post', `${A}/${id}/withdraw`)).status).toBe(404);

    await unscopedPrisma.drive.update({
      where: { id: driveId },
      data: { status: 'REGISTRATION_CLOSED' },
    });
    expect(errorCode(await browser.send('post', `${A}/${id}/withdraw`))).toBe('DRIVE_CLOSED');
  });

  it('lists the student’s own applications, newest first', async () => {
    const { apply, browser } = await student(collegeA);
    const first = application(await apply((await role(collegeA)).jobProfileId));
    const second = application(await apply((await role(collegeA)).jobProfileId));
    await (await student(collegeA)).apply((await role(collegeA)).jobProfileId);

    const res = await browser.send('get', A);
    const list = res.body as { data: MyApplicationDto[]; nextCursor: string | null };
    expect(list.data.map((a) => a.id)).toEqual([second.id, first.id]);
    const withdrawn = await browser.send('get', `${A}?status=WITHDRAWN`);
    expect((withdrawn.body as { data: unknown[] }).data).toEqual([]);
  });

  it('isolates applications by tenant', () =>
    expectTenantIsolation((db) => ({
      create: async () => {
        const dept = await db.department.create({
          data: { code: 'X', name: 'X' } as Prisma.DepartmentUncheckedCreateInput,
        });
        const company = await db.company.create({
          data: { name: 'Iso', createdById: 't' } as Prisma.CompanyUncheckedCreateInput,
        });
        const drive = await db.drive.create({
          data: {
            companyId: company.id,
            title: 'Iso',
            type: 'FULL_TIME',
            mode: 'ON_CAMPUS',
            createdById: 't',
          } as Prisma.DriveUncheckedCreateInput,
        });
        const jp = await db.jobProfile.create({
          data: { driveId: drive.id, title: 'R' } as Prisma.JobProfileUncheckedCreateInput,
        });
        const user = await db.user.create({
          data: {
            email: `${randomUUID()}@x.test`,
            name: 'S',
            role: 'STUDENT',
          },
        });
        const p = await db.studentProfile.create({
          data: {
            userId: user.id,
            regNo: randomUUID().slice(0, 8),
            departmentId: dept.id,
            graduationYear: 2027,
          } as Prisma.StudentProfileUncheckedCreateInput,
        });
        return db.application.create({
          data: {
            studentId: p.id,
            driveId: drive.id,
            jobProfileId: jp.id,
          } as Prisma.ApplicationUncheckedCreateInput,
        });
      },
      read: (id) => createApplicationsRepository(db).withEvents(id),
      update: (id) => db.application.update({ where: { id }, data: { status: 'REJECTED' } }),
      remove: (id) => db.application.delete({ where: { id } }),
    })));
});
