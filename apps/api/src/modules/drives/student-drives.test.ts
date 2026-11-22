import { randomUUID } from 'node:crypto';
import { unscopedPrisma, type DriveStatus, type Prisma } from '@tnp/db';
import {
  evaluateEligibility,
  type EligibilityRules,
  type StudentDriveDto,
  type StudentDriveListItem,
} from '@tnp/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';

const { app } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();
const M = '/api/v1/me/drives';
const DAY = 86_400_000;
const LPA = 10_000_000;
const POLICY = { maxOffers: 1, tiers: [], blockAfterAccept: true, allowUpgrade: true };

type College = { id: string; slug: string };
const ids = {
  cse: new Map<string, string>(),
  me: new Map<string, string>(),
  company: new Map<string, string>(),
};

beforeAll(async () => {
  for (const college of [collegeA, collegeB]) {
    await unscopedPrisma.placementPolicy.create({ data: { institutionId: college.id } });
    for (const code of ['CSE', 'ME'] as const) {
      const d = await unscopedPrisma.department.create({
        data: { institutionId: college.id, code, name: code },
      });
      ids[code === 'CSE' ? 'cse' : 'me'].set(college.id, d.id);
    }
    const c = await unscopedPrisma.company.create({
      data: { institutionId: college.id, name: 'Feed Co', createdById: 'seed' },
    });
    ids.company.set(college.id, c.id);
  }
});

async function drive(
  college: College,
  status: DriveStatus,
  title: string,
  eligibility: EligibilityRules,
  extra: Partial<Prisma.DriveUncheckedCreateInput> = {},
) {
  const now = Date.now();
  const row = await unscopedPrisma.drive.create({
    data: {
      institutionId: college.id,
      companyId: ids.company.get(college.id) ?? '',
      title,
      description: 'Feed test drive.',
      type: 'FULL_TIME',
      mode: 'ON_CAMPUS',
      status,
      eligibility: eligibility,
      registrationOpensAt: new Date(now - DAY),
      registrationClosesAt: new Date(now + 3 * DAY),
      createdById: 'seed',
      jobProfiles: {
        create: [{ institutionId: college.id, title: 'Engineer', ctcPaise: 9 * LPA }],
      },
      rounds: {
        create: [
          { institutionId: college.id, sequence: 1, name: 'Interview', type: 'HR', isFinal: true },
        ],
      },
      ...extra,
    },
  });
  return row.id;
}

/** A signed-in student: CSE 2027, CGPA 7.40, 10th 82%, diploma 68%, one active backlog. */
async function student(
  college: College,
  verificationStatus: 'VERIFIED' | 'SUBMITTED' = 'VERIFIED',
) {
  const user = await makeUser(college.id, { role: 'STUDENT' });
  const profile = await unscopedPrisma.studentProfile.create({
    data: {
      institutionId: college.id,
      userId: user.id,
      regNo: `R-${randomUUID().slice(0, 8)}`,
      departmentId: ids.cse.get(college.id) ?? '',
      graduationYear: 2027,
      gender: 'FEMALE',
      cgpa: '7.40',
      activeBacklogs: 1,
      totalBacklogs: 2,
      verificationStatus,
    },
  });
  await unscopedPrisma.academicRecord.createMany({
    data: [
      { level: 'TENTH' as const, score: 82, passingYear: 2020 },
      { level: 'DIPLOMA' as const, score: 68, passingYear: 2023 },
    ].map((a) => ({
      ...a,
      institutionId: college.id,
      studentId: profile.id,
      scoreType: 'PERCENTAGE' as const,
    })),
  });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  return { browser, profile };
}

/** The same student as evaluateEligibility sees them. */
const asEvaluated = (college: College) => ({
  departmentId: ids.cse.get(college.id) ?? '',
  graduationYear: 2027,
  gender: 'FEMALE' as const,
  cgpa: '7.4',
  tenthPct: '82',
  twelfthPct: null,
  diplomaPct: '68',
  activeBacklogs: 1,
  totalBacklogs: 2,
  gapYears: 0,
});

describe('student drive feed', () => {
  it('lists open and announced drives only, open first, with eligibility', async () => {
    const tag = randomUUID().slice(0, 6);
    const open = await drive(collegeA, 'REGISTRATION_OPEN', `Open ${tag}`, { minCgpa: 7 });
    const announced = await drive(
      collegeA,
      'PUBLISHED',
      `Announced ${tag}`,
      { minCgpa: 8 },
      {
        registrationOpensAt: new Date(Date.now() + DAY),
        registrationClosesAt: new Date(Date.now() + 5 * DAY),
      },
    );
    for (const status of ['DRAFT', 'CANCELLED', 'CLOSED', 'REGISTRATION_CLOSED'] as const) {
      await drive(collegeA, status, `${status} ${tag}`, {});
    }
    await drive(collegeB, 'REGISTRATION_OPEN', `Other college ${tag}`, {});

    const { browser } = await student(collegeA);
    const res = await browser.send('get', M);
    expect(res.status).toBe(200);
    const mine = (res.body as { data: StudentDriveListItem[] }).data.filter((d) =>
      d.title.endsWith(tag),
    );
    expect(mine.map((d) => [d.id, d.status, d.eligible])).toEqual([
      [open, 'REGISTRATION_OPEN', true],
      [announced, 'PUBLISHED', false],
    ]);
    expect(mine[0]).toMatchObject({ maxCtcPaise: 90_000_000, maxStipendPaise: null, reasons: [] });
  });

  it('gives the same reasons as evaluateEligibility, for every rule the student misses', async () => {
    const rules: EligibilityRules = {
      minCgpa: 7.5,
      minTenthPct: 85,
      minTwelfthPct: 60,
      minDiplomaPct: 70,
      maxActiveBacklogs: 0,
      allowedDepartmentIds: [ids.me.get(collegeA.id) ?? ''],
      graduationYears: [2026],
      genders: ['MALE'],
    };
    const id = await drive(collegeA, 'REGISTRATION_OPEN', 'Strict drive', rules);
    const { browser } = await student(collegeA);
    const res = await browser.send('get', `${M}/${id}`);
    expect(res.status).toBe(200);
    const d = (res.body as { drive: StudentDriveDto }).drive;

    const expected = evaluateEligibility(asEvaluated(collegeA), rules, POLICY, {
      placementStatus: 'UNPLACED',
      offerCount: 0,
      acceptedCtcPaise: null,
      driveCtcPaise: 9 * LPA,
    });
    expect(d.reasons).toEqual(expected.reasons);
    expect(d.reasons.map((r) => r.code)).toEqual([
      'CGPA_TOO_LOW',
      'TENTH_TOO_LOW',
      'DIPLOMA_TOO_LOW',
      'TOO_MANY_ACTIVE_BACKLOGS',
      'DEPARTMENT_NOT_ALLOWED',
      'BATCH_NOT_ALLOWED',
      'GENDER_NOT_ALLOWED',
    ]);
    expect(d).toMatchObject({ eligible: false, canApply: false, profileVerified: true });
    expect(d.rounds).toMatchObject([{ name: 'Interview', isFinal: true }]);
  });

  it('lets only a verified, eligible student apply, and only while registration is open', async () => {
    const open = await drive(collegeA, 'REGISTRATION_OPEN', 'Apply check', {});
    const announced = await drive(collegeA, 'PUBLISHED', 'Not yet', {});
    const verified = await student(collegeA);
    const submitted = await student(collegeA, 'SUBMITTED');
    const get = async (b: Browser, id: string) =>
      ((await b.send('get', `${M}/${id}`)).body as { drive: StudentDriveDto }).drive;

    expect(await get(verified.browser, open)).toMatchObject({ eligible: true, canApply: true });
    expect(await get(verified.browser, announced)).toMatchObject({
      eligible: true,
      canApply: false,
    });
    expect(await get(submitted.browser, open)).toMatchObject({
      eligible: true,
      profileVerified: false,
      canApply: false,
    });
  });

  it('filters by kind and eligibility, and pages', async () => {
    const tag = randomUUID().slice(0, 6);
    for (let i = 0; i < 3; i++) await drive(collegeB, 'REGISTRATION_OPEN', `Page ${tag} ${i}`, {});
    await drive(collegeB, 'REGISTRATION_OPEN', `Page ${tag} strict`, { minCgpa: 9 });
    await drive(collegeB, 'REGISTRATION_OPEN', `Page ${tag} intern`, {}, { type: 'INTERNSHIP' });
    const { browser } = await student(collegeB);
    const list = async (q: string) =>
      (await browser.send('get', `${M}?${q}`)).body as {
        data: StudentDriveListItem[];
        nextCursor: string | null;
      };

    expect((await list('eligible=false')).data.map((d) => d.title)).toContain(`Page ${tag} strict`);
    expect((await list('eligible=true')).data.every((d) => d.eligible)).toBe(true);
    expect((await list('type=INTERNSHIP')).data.map((d) => d.title)).toEqual([
      `Page ${tag} intern`,
    ]);

    const first = await list('limit=2');
    expect(first.data).toHaveLength(2);
    const second = await list(`limit=2&cursor=${first.nextCursor}`);
    expect(second.data.map((d) => d.id)).not.toContain(first.data[0]?.id);
  });

  it('hides drafts and other colleges’ drives', async () => {
    const draft = await drive(collegeA, 'DRAFT', 'Hidden draft', {});
    const other = await drive(collegeB, 'REGISTRATION_OPEN', 'Elsewhere', {});
    const { browser } = await student(collegeA);
    expect((await browser.send('get', `${M}/${draft}`)).status).toBe(404);
    expect((await browser.send('get', `${M}/${other}`)).status).toBe(404);
  });

  it('is for students only', async () => {
    const staff = await makeUser(collegeA.id, { role: 'TNP_STAFF' });
    const browser = new Browser(app);
    await browser.signIn(staff, collegeA.slug);
    expect(errorCode(await browser.send('get', M))).toBe('FORBIDDEN');
    expect((await new Browser(app).send('get', M)).status).toBe(401);
  });
});
