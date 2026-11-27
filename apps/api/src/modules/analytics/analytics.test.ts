import { randomUUID } from 'node:crypto';
import { unscopedPrisma, type OfferStatus } from '@tnp/db';
import type { AnalyticsBreakdownDto, AnalyticsSummaryDto, BreakdownRow } from '@tnp/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';

const { app } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();

const LPA = 10_000_000;
const HOUR = 3_600_000;
/** A monthly internship stipend of ₹25,000, in paise: it is never a CTC. */
const STIPEND = 25_000 * 100;

type College = { id: string; slug: string };
/** A student of the fixture: which department and batch, and the offers they hold. */
type Plan = {
  dept: 'CSE' | 'ECE';
  year?: number;
  optedOut?: boolean;
  offers?: { company: 'Acme' | 'Globex'; status: OfferStatus; lpa: number | null }[];
};

const departments = new Map<string, Map<string, string>>();
const companies = new Map<string, Map<string, string>>();

/** A drive of `company`, with one role paying `lpa` (or an internship when it is null). */
async function role(college: College, company: string, lpa: number | null) {
  const internship = lpa === null;
  const drive = await unscopedPrisma.drive.create({
    data: {
      institutionId: college.id,
      companyId: companies.get(college.id)?.get(company) ?? '',
      title: `Drive ${randomUUID().slice(0, 6)}`,
      type: internship ? 'INTERNSHIP' : 'FULL_TIME',
      mode: 'ON_CAMPUS',
      status: 'IN_PROGRESS',
      createdById: 'seed',
      jobProfiles: {
        create: [
          {
            institutionId: college.id,
            title: internship ? 'Intern' : 'Engineer',
            ...(internship ? { stipendPaise: STIPEND } : { ctcPaise: (lpa ?? 0) * LPA }),
          },
        ],
      },
    },
    include: { jobProfiles: true },
  });
  return { driveId: drive.id, jobProfileId: drive.jobProfiles[0]?.id ?? '' };
}

/** One student, their applications and their offers, exactly as the plan describes. */
async function seedStudent(college: College, plan: Plan) {
  const user = await makeUser(college.id, { role: 'STUDENT' });
  const placed = plan.offers?.some((o) => o.status === 'ACCEPTED') ?? false;
  const profile = await unscopedPrisma.studentProfile.create({
    data: {
      institutionId: college.id,
      userId: user.id,
      regNo: `R-${randomUUID().slice(0, 8)}`,
      departmentId: departments.get(college.id)?.get(plan.dept) ?? '',
      graduationYear: plan.year ?? 2027,
      placementStatus: plan.optedOut ? 'OPTED_OUT' : placed ? 'PLACED' : 'UNPLACED',
    },
  });
  const offers = [];
  for (const offer of plan.offers ?? []) {
    const target = await role(college, offer.company, offer.lpa);
    const application = await unscopedPrisma.application.create({
      data: {
        institutionId: college.id,
        studentId: profile.id,
        ...target,
        status: offer.status === 'ACCEPTED' ? 'SELECTED' : 'IN_ROUNDS',
      },
    });
    offers.push(
      await unscopedPrisma.offer.create({
        data: {
          institutionId: college.id,
          applicationId: application.id,
          ...(offer.lpa === null ? { stipendPaise: STIPEND } : { ctcPaise: offer.lpa * LPA }),
          acceptBy: new Date(Date.now() + 48 * HOUR),
          status: offer.status,
          issuedById: 'seed',
        },
      }),
    );
  }
  return { user, profile, offers };
}

async function setUpCollege(college: College, plans: Plan[]) {
  await unscopedPrisma.placementPolicy.create({
    data: { institutionId: college.id, maxOffers: 2, blockAfterAccept: false },
  });
  const depts = new Map<string, string>();
  for (const code of ['CSE', 'ECE']) {
    const d = await unscopedPrisma.department.create({
      data: { institutionId: college.id, code, name: code },
    });
    depts.set(code, d.id);
  }
  departments.set(college.id, depts);
  const cos = new Map<string, string>();
  for (const name of ['Acme', 'Globex']) {
    const c = await unscopedPrisma.company.create({
      data: { institutionId: college.id, name, createdById: 'seed' },
    });
    cos.set(name, c.id);
  }
  companies.set(college.id, cos);
  const seeded = [];
  for (const plan of plans) seeded.push(await seedStudent(college, plan));
  return seeded;
}

/**
 * College A's batch of 2027, hand-written so every figure below can be checked by counting:
 *
 * | student | dept | offers                                  |
 * |---------|------|-----------------------------------------|
 * | 1       | CSE  | Acme accepted, 12 LPA                   |
 * | 2       | CSE  | Acme accepted, 8 LPA                    |
 * | 3       | CSE  | Globex accepted, 16 LPA                 |
 * | 4       | CSE  | Acme issued 10 LPA; Globex declined 6   |
 * | 5       | CSE  | none, opted out of placement            |
 * | 6       | CSE  | Globex accepted internship, stipend only|
 * | 7       | ECE  | Globex accepted, 4 LPA                  |
 * | 8       | ECE  | Acme revoked, 30 LPA (counts nowhere)   |
 *
 * Plus one student in the batch of 2026 (CSE, Acme accepted at 20 LPA).
 */
const BATCH_2027: Plan[] = [
  { dept: 'CSE', offers: [{ company: 'Acme', status: 'ACCEPTED', lpa: 12 }] },
  { dept: 'CSE', offers: [{ company: 'Acme', status: 'ACCEPTED', lpa: 8 }] },
  { dept: 'CSE', offers: [{ company: 'Globex', status: 'ACCEPTED', lpa: 16 }] },
  {
    dept: 'CSE',
    offers: [
      { company: 'Acme', status: 'ISSUED', lpa: 10 },
      { company: 'Globex', status: 'DECLINED', lpa: 6 },
    ],
  },
  { dept: 'CSE', optedOut: true },
  { dept: 'CSE', offers: [{ company: 'Globex', status: 'ACCEPTED', lpa: null }] },
  { dept: 'ECE', offers: [{ company: 'Globex', status: 'ACCEPTED', lpa: 4 }] },
  { dept: 'ECE', offers: [{ company: 'Acme', status: 'REVOKED', lpa: 30 }] },
];

const COLLEGE_A: Plan[] = [
  ...BATCH_2027,
  { dept: 'CSE', year: 2026, offers: [{ company: 'Acme', status: 'ACCEPTED', lpa: 20 }] },
];

/** College B's own figures, high enough that a leak into college A's would be obvious. */
const COLLEGE_B: Plan[] = [
  { dept: 'CSE', offers: [{ company: 'Acme', status: 'ACCEPTED', lpa: 50 }] },
  { dept: 'CSE', offers: [{ company: 'Acme', status: 'ACCEPTED', lpa: 50 }] },
  { dept: 'ECE' },
];

/** One officer per college, signed in once: sign-in is rate limited per address and account. */
const officers = new Map<string, Browser>();
const officer = (college: College) => officers.get(college.id) as Browser;

beforeAll(async () => {
  for (const [college, plans] of [
    [collegeA, COLLEGE_A],
    [collegeB, COLLEGE_B],
  ] as const) {
    await setUpCollege(college, plans);
    const user = await makeUser(college.id, { role: 'TNP_OFFICER', twoFactor: true });
    const browser = new Browser(app);
    await browser.signIn(user, college.slug);
    officers.set(college.id, browser);
  }
}, 180_000);

const summaryOf = (res: { body: unknown }) => (res.body as AnalyticsSummaryDto).summary;
const rowsOf = (res: { body: unknown }) => (res.body as AnalyticsBreakdownDto).rows;
const byLabel = (rows: BreakdownRow[], label: string) => rows.find((r) => r.label === label);

describe('GET /analytics/summary', () => {
  it('reports the batch figures a T&P officer would count by hand', async () => {
    const browser = officer(collegeA);
    const res = await browser.send('get', '/api/v1/analytics/summary?graduationYear=2027');
    expect(res.status).toBe(200);
    expect(summaryOf(res)).toEqual({
      // Students 1 to 8, student 5 opted out.
      eligibleStudents: 8,
      optedOut: 1,
      // Students 1, 2, 3, 6 and 7 accepted an offer.
      placedCount: 5,
      // 5 of the 7 who did not opt out.
      placedPercent: 71.4,
      // 12, 8, 16 and 4 LPA: the internship carries no CTC, so it is left out.
      medianCtcPaise: 10 * LPA,
      averageCtcPaise: 10 * LPA,
      highestCtcPaise: 16 * LPA,
      // Seven offers stand; student 8's revoked offer counts nowhere.
      offerCount: 7,
      // Seven offers among the six students who received one.
      offersPerStudent: 1.17,
    });
  });

  it('counts the whole college when no cohort is named', async () => {
    const browser = officer(collegeA);
    const res = await browser.send('get', '/api/v1/analytics/summary');
    expect(summaryOf(res)).toMatchObject({
      eligibleStudents: 9,
      placedCount: 6,
      // The student of 2026 was placed at 20 LPA.
      highestCtcPaise: 20 * LPA,
      offerCount: 8,
    });
  });

  it('narrows the offers it counts by drive type, and leaves the cohort alone', async () => {
    const browser = officer(collegeA);
    const res = await browser.send(
      'get',
      '/api/v1/analytics/summary?graduationYear=2027&driveType=FULL_TIME',
    );
    expect(summaryOf(res)).toMatchObject({
      // The cohort is the same batch; only the internship offer drops out.
      eligibleStudents: 8,
      optedOut: 1,
      placedCount: 4,
      placedPercent: 57.1,
      offerCount: 6,
      highestCtcPaise: 16 * LPA,
    });
  });

  it('narrows the offers it counts by CTC range', async () => {
    const browser = officer(collegeA);
    const res = await browser.send(
      'get',
      `/api/v1/analytics/summary?graduationYear=2027&minCtcPaise=${10 * LPA}`,
    );
    // Only the 12, 16 and 10 LPA offers are left: two of them accepted.
    expect(summaryOf(res)).toMatchObject({
      placedCount: 2,
      medianCtcPaise: 14 * LPA,
      highestCtcPaise: 16 * LPA,
      offerCount: 3,
    });
  });

  it('reports zeroes for a cohort with nobody in it', async () => {
    const browser = officer(collegeA);
    const res = await browser.send('get', '/api/v1/analytics/summary?graduationYear=2035');
    expect(summaryOf(res)).toEqual({
      eligibleStudents: 0,
      optedOut: 0,
      placedCount: 0,
      placedPercent: 0,
      medianCtcPaise: null,
      averageCtcPaise: null,
      highestCtcPaise: null,
      offerCount: 0,
      offersPerStudent: 0,
    });
  });

  it('refuses an upside-down CTC range and an unknown filter', async () => {
    const browser = officer(collegeA);
    const flipped = await browser.send(
      'get',
      `/api/v1/analytics/summary?minCtcPaise=${20 * LPA}&maxCtcPaise=${LPA}`,
    );
    expect(errorCode(flipped)).toBe('VALIDATION_FAILED');
    const unknown = await browser.send('get', '/api/v1/analytics/summary?branch=CSE');
    expect(errorCode(unknown)).toBe('VALIDATION_FAILED');
  });
});

describe('GET /analytics/breakdown', () => {
  it('groups the batch by department', async () => {
    const browser = officer(collegeA);
    const res = await browser.send(
      'get',
      '/api/v1/analytics/breakdown?by=department&graduationYear=2027',
    );
    expect(res.status).toBe(200);
    const rows = rowsOf(res);
    expect(rows.map((r) => r.label)).toEqual(['CSE', 'ECE']);
    expect(byLabel(rows, 'CSE')).toMatchObject({
      // Students 1 to 6, student 5 opted out, four of them placed.
      eligibleStudents: 6,
      optedOut: 1,
      placedCount: 4,
      placedPercent: 80,
      // 12, 8 and 16 LPA.
      medianCtcPaise: 12 * LPA,
      averageCtcPaise: 12 * LPA,
      highestCtcPaise: 16 * LPA,
      offerCount: 6,
      offersPerStudent: 1.2,
    });
    expect(byLabel(rows, 'ECE')).toMatchObject({
      // Students 7 and 8; student 8's only offer was revoked.
      eligibleStudents: 2,
      optedOut: 0,
      placedCount: 1,
      placedPercent: 50,
      medianCtcPaise: 4 * LPA,
      highestCtcPaise: 4 * LPA,
      offerCount: 1,
      offersPerStudent: 1,
    });
  });

  it('groups by company, which is a group of offers rather than a cohort', async () => {
    const browser = officer(collegeA);
    const res = await browser.send(
      'get',
      '/api/v1/analytics/breakdown?by=company&graduationYear=2027',
    );
    const rows = rowsOf(res);
    expect(rows.map((r) => r.label)).toEqual(['Acme', 'Globex']);
    expect(byLabel(rows, 'Acme')).toMatchObject({
      // 12 and 8 LPA accepted, 10 LPA still open; the revoked offer is not counted.
      eligibleStudents: 0,
      optedOut: 0,
      placedPercent: 0,
      placedCount: 2,
      medianCtcPaise: 10 * LPA,
      highestCtcPaise: 12 * LPA,
      offerCount: 3,
    });
    expect(byLabel(rows, 'Globex')).toMatchObject({
      // 16 and 4 LPA and the internship accepted, 6 LPA declined.
      placedCount: 3,
      medianCtcPaise: 10 * LPA,
      highestCtcPaise: 16 * LPA,
      offerCount: 4,
    });
  });

  it('groups by graduation year', async () => {
    const browser = officer(collegeA);
    const res = await browser.send('get', '/api/v1/analytics/breakdown?by=year');
    const rows = rowsOf(res);
    expect(rows.map((r) => r.label)).toEqual(['2026', '2027']);
    expect(byLabel(rows, '2026')).toMatchObject({
      eligibleStudents: 1,
      placedCount: 1,
      placedPercent: 100,
      medianCtcPaise: 20 * LPA,
      highestCtcPaise: 20 * LPA,
    });
    expect(byLabel(rows, '2027')).toMatchObject({
      eligibleStudents: 8,
      placedCount: 5,
      placedPercent: 71.4,
      highestCtcPaise: 16 * LPA,
    });
  });

  it('spreads the accepted CTCs across the bands, empty bands included', async () => {
    const browser = officer(collegeA);
    const res = await browser.send(
      'get',
      '/api/v1/analytics/breakdown?by=ctcBand&graduationYear=2027',
    );
    const rows = rowsOf(res);
    // Every band comes back, in band order, so the distribution keeps its shape.
    expect(rows.map((r) => r.label)).toEqual([
      'Under 5 LPA',
      '5 to 10 LPA',
      '10 to 20 LPA',
      '20 LPA and above',
    ]);
    // Accepted: 4 LPA, 8 LPA, 12 and 16 LPA, and nothing above 20. The internship has no CTC.
    expect(rows.map((r) => r.placedCount)).toEqual([1, 1, 2, 0]);
    expect(byLabel(rows, '10 to 20 LPA')).toMatchObject({
      eligibleStudents: 0,
      placedPercent: 0,
      medianCtcPaise: 14 * LPA,
      highestCtcPaise: 16 * LPA,
    });
    expect(byLabel(rows, '20 LPA and above')).toMatchObject({
      placedCount: 0,
      offerCount: 0,
      medianCtcPaise: null,
      highestCtcPaise: null,
    });
  });

  it('refuses a dimension it does not group by', async () => {
    const browser = officer(collegeA);
    const res = await browser.send('get', '/api/v1/analytics/breakdown?by=gender');
    expect(errorCode(res)).toBe('VALIDATION_FAILED');
  });
});

describe('access', () => {
  it('needs a signed-in user with student:read', async () => {
    const anonymous = await new Browser(app).send('get', '/api/v1/analytics/summary');
    expect(anonymous.status).toBe(401);

    const user = await makeUser(collegeA.id, { role: 'STUDENT' });
    const browser = new Browser(app);
    await browser.signIn(user, collegeA.slug);
    const res = await browser.send('get', '/api/v1/analytics/summary');
    expect(res.status).toBe(403);
  });

  // Raw SQL is not scoped by the Prisma extension, so each statement must filter the college
  // itself. College B's two students placed at 50 LPA must not reach college A's figures.
  it('never counts another college', async () => {
    const a = summaryOf(await officer(collegeA).send('get', '/api/v1/analytics/summary'));
    expect(a.eligibleStudents).toBe(9);
    expect(a.highestCtcPaise).toBe(20 * LPA);

    const b = summaryOf(await officer(collegeB).send('get', '/api/v1/analytics/summary'));
    expect(b).toMatchObject({
      eligibleStudents: 3,
      placedCount: 2,
      highestCtcPaise: 50 * LPA,
      offerCount: 2,
    });
  });
});

describe('caching', () => {
  it('serves figures for up to five minutes, and refreshes them when an offer is accepted', async () => {
    const college = collegeB;
    const browser = officer(college);
    const path = '/api/v1/analytics/summary?graduationYear=2027';
    const before = summaryOf(await browser.send('get', path));

    // A student placed behind the API's back: the cached figures should not move.
    await seedStudent(college, {
      dept: 'ECE',
      offers: [{ company: 'Globex', status: 'ACCEPTED', lpa: 9 }],
    });
    expect(summaryOf(await browser.send('get', path))).toEqual(before);

    // A student accepting an offer invalidates the college's figures, so the next read is fresh.
    const student = await seedStudent(college, {
      dept: 'ECE',
      offers: [{ company: 'Globex', status: 'ISSUED', lpa: 7 }],
    });
    const studentBrowser = new Browser(app);
    await studentBrowser.signIn(student.user, college.slug);
    const accept = await studentBrowser.send(
      'post',
      `/api/v1/me/offers/${student.offers[0]?.id}/accept`,
    );
    expect(accept.status).toBe(200);

    const after = summaryOf(await browser.send('get', path));
    expect(after).toMatchObject({
      // The two seeded students plus the one who just accepted.
      eligibleStudents: before.eligibleStudents + 2,
      placedCount: before.placedCount + 2,
      highestCtcPaise: 50 * LPA,
    });
  });
});
