import { randomUUID } from 'node:crypto';
import { unscopedPrisma, type Prisma } from '@tnp/db';
import { expectTenantIsolation } from '@tnp/db/testing';
import type { DriveDto, EligibleCount } from '@tnp/shared';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';
import { createDrivesRepository } from './drives.repository.js';

const { app, driveJobs } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();
const D = '/api/v1/drives';
const HOUR = 3_600_000;
const LPA = 10_000_000;

type College = { id: string; slug: string };
const companies = new Map<string, string>();
const departments = new Map<string, string>();

beforeAll(async () => {
  for (const college of [collegeA, collegeB]) {
    await unscopedPrisma.placementPolicy.create({ data: { institutionId: college.id } });
    const dept = await unscopedPrisma.department.create({
      data: { institutionId: college.id, code: 'CSE', name: 'Computer Science' },
    });
    departments.set(college.id, dept.id);
    const company = await unscopedPrisma.company.create({
      data: { institutionId: college.id, name: 'Drive Test Co', createdById: 'seed' },
    });
    companies.set(college.id, company.id);
  }
});

afterEach(() => {
  vi.useRealTimers();
});

async function staff(college: College, role: 'TNP_STAFF' | 'STUDENT' | 'RECRUITER' = 'TNP_STAFF') {
  const user = await makeUser(college.id, { role });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  return { browser, user };
}

const drive = (res: { body: unknown }) => (res.body as { drive: DriveDto }).drive;
const inHours = (h: number) => new Date(Date.now() + h * HOUR).toISOString();

/** A draft that can be published as it is. */
const complete = (college: College) => ({
  companyId: companies.get(college.id) ?? '',
  title: 'Graduate Engineer',
  description: 'Build and run our services.',
  type: 'FULL_TIME',
  mode: 'ON_CAMPUS',
  location: 'Pune',
  eligibility: { minCgpa: 7, minTenthPct: 60 },
  registrationOpensAt: inHours(24),
  registrationClosesAt: inHours(72),
  jobProfiles: [{ title: 'SDE 1', ctcPaise: 12 * LPA, openings: 10 }],
  rounds: [
    { name: 'Online test', type: 'CODING' },
    { name: 'Interview', type: 'TECHNICAL', venue: 'Seminar hall' },
  ],
});

async function createDrive(browser: Browser, body: object) {
  const res = await browser.send('post', D, body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return drive(res);
}

const events = (driveId: string) =>
  unscopedPrisma.driveEvent.findMany({ where: { driveId }, orderBy: { createdAt: 'asc' } });

describe('drafts', () => {
  it('creates, reads and changes a draft with its roles and rounds, auditing each change', async () => {
    const { browser, user } = await staff(collegeA);
    const created = await createDrive(browser, complete(collegeA));
    expect(created).toMatchObject({
      status: 'DRAFT',
      company: { name: 'Drive Test Co' },
      eligibility: { minCgpa: 7, minTenthPct: 60 },
      jobProfiles: [{ title: 'SDE 1', ctcPaise: 120_000_000, stipendPaise: null, openings: 10 }],
      rounds: [
        { sequence: 1, name: 'Online test', isFinal: false },
        { sequence: 2, name: 'Interview', isFinal: true, venue: 'Seminar hall' },
      ],
    });

    const changed = await browser.send('patch', `${D}/${created.id}`, {
      title: 'Graduate Engineer Trainee',
      jobProfiles: [
        { title: 'SDE 1', ctcPaise: 12 * LPA },
        { title: 'Data engineer', ctcPaise: 14 * LPA },
      ],
      rounds: [{ name: 'Interview', type: 'HR' }],
    });
    expect(changed.status).toBe(200);
    expect(drive(changed)).toMatchObject({
      title: 'Graduate Engineer Trainee',
      jobProfiles: [{ title: 'SDE 1' }, { title: 'Data engineer', ctcPaise: 140_000_000 }],
      rounds: [{ sequence: 1, name: 'Interview', isFinal: true }],
    });

    const list = await browser.send('get', `${D}?status=DRAFT`);
    const item = (
      list.body as { data: { id: string; roleCount: number; maxCtcPaise: number }[] }
    ).data.find((d) => d.id === created.id);
    expect(item).toMatchObject({ roleCount: 2, maxCtcPaise: 140_000_000 });

    for (const action of ['drive.create', 'drive.update']) {
      const rows = await unscopedPrisma.auditLog.findMany({
        where: { action, entityId: created.id },
      });
      expect(rows).toMatchObject([{ actorId: user.id }]);
    }
  });

  it('refuses a company that is not in the college’s directory', async () => {
    const { browser } = await staff(collegeA);
    const res = await browser.send('post', D, {
      ...complete(collegeA),
      companyId: companies.get(collegeB.id),
    });
    expect(res.status).toBe(400);
    expect((res.body as { error: { details: unknown } }).error.details).toEqual([
      { path: 'companyId', message: 'Choose a company from your directory.' },
    ]);
  });

  it('validates rules, dates and money, and refuses unknown fields', async () => {
    const { browser } = await staff(collegeA);
    for (const change of [
      { eligibility: { minCgpa: 11 } },
      { registrationOpensAt: inHours(10), registrationClosesAt: inHours(5) },
      { jobProfiles: [{ title: 'SDE', ctcPaise: 12.5 }] },
      { institutionId: collegeB.id },
      { status: 'PUBLISHED' },
    ]) {
      const res = await browser.send('post', D, { ...complete(collegeA), ...change });
      expect(res.status, JSON.stringify(change)).toBe(400);
    }
  });

  it('deletes drafts only', async () => {
    const { browser } = await staff(collegeA);
    const draft = await createDrive(browser, complete(collegeA));
    expect((await browser.send('delete', `${D}/${draft.id}`)).status).toBe(204);
    expect((await browser.send('get', `${D}/${draft.id}`)).status).toBe(404);
    expect(
      (await unscopedPrisma.drive.findUniqueOrThrow({ where: { id: draft.id } })).deletedAt,
    ).not.toBeNull();

    const published = await createDrive(browser, complete(collegeA));
    await browser.send('post', `${D}/${published.id}/publish`);
    const res = await browser.send('delete', `${D}/${published.id}`);
    expect(errorCode(res)).toBe('DRIVE_NOT_EDITABLE');
  });
});

describe('lifecycle', () => {
  it('lists what a draft lacks before it can be published', async () => {
    const { browser } = await staff(collegeA);
    const { id } = await createDrive(browser, {
      companyId: companies.get(collegeA.id),
      title: 'Bare draft',
      type: 'FULL_TIME',
      mode: 'VIRTUAL',
    });
    const res = await browser.send('post', `${D}/${id}/publish`);
    expect(res.status).toBe(409);
    expect(errorCode(res)).toBe('DRIVE_INCOMPLETE');
    expect((res.body as { error: { details: unknown } }).error.details).toEqual({
      problems: ['DESCRIPTION_MISSING', 'NO_JOB_PROFILE', 'DATES_MISSING'],
    });
  });

  it('walks a drive through every step, recording each transition', async () => {
    const { browser, user } = await staff(collegeA);
    const { id } = await createDrive(browser, complete(collegeA));
    const steps = [
      ['publish', 'PUBLISHED'],
      ['open', 'REGISTRATION_OPEN'],
      ['close', 'REGISTRATION_CLOSED'],
      ['start', 'IN_PROGRESS'],
      ['declare-results', 'RESULTS_DECLARED'],
      ['close-drive', 'CLOSED'],
    ] as const;
    for (const [action, status] of steps) {
      const res = await browser.send('post', `${D}/${id}/${action}`);
      expect(res.status, action).toBe(200);
      expect(drive(res).status).toBe(status);
    }
    const history = await events(id);
    expect(history.map((e) => [e.event, e.fromStatus, e.toStatus])).toEqual([
      ['PUBLISH', 'DRAFT', 'PUBLISHED'],
      ['OPEN', 'PUBLISHED', 'REGISTRATION_OPEN'],
      ['CLOSE', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED'],
      ['START', 'REGISTRATION_CLOSED', 'IN_PROGRESS'],
      ['DECLARE_RESULTS', 'IN_PROGRESS', 'RESULTS_DECLARED'],
      ['CLOSE_DRIVE', 'RESULTS_DECLARED', 'CLOSED'],
    ]);
    expect(history.every((e) => e.actorId === user.id)).toBe(true);
    expect(drive(await browser.send('get', `${D}/${id}`)).events).toHaveLength(6);
    const audited = await unscopedPrisma.auditLog.count({
      where: { entityId: id, action: { startsWith: 'drive.' }, NOT: { action: 'drive.create' } },
    });
    expect(audited).toBe(6);
  });

  it.each([
    ['a draft', [] as string[]],
    ['a published drive', ['publish']],
    ['a drive open for registration', ['publish', 'open']],
  ])('cancels %s', async (_label, before) => {
    const { browser } = await staff(collegeA);
    const { id } = await createDrive(browser, complete(collegeA));
    for (const action of before) await browser.send('post', `${D}/${id}/${action}`);
    const res = await browser.send('post', `${D}/${id}/cancel`);
    expect(drive(res).status).toBe('CANCELLED');
  });

  it('refuses steps out of order', async () => {
    const { browser } = await staff(collegeA);
    const { id } = await createDrive(browser, complete(collegeA));
    for (const action of ['open', 'close', 'start', 'declare-results', 'close-drive']) {
      expect(errorCode(await browser.send('post', `${D}/${id}/${action}`)), action).toBe(
        'INVALID_TRANSITION',
      );
    }
    for (const action of ['publish', 'open', 'close', 'start']) {
      await browser.send('post', `${D}/${id}/${action}`);
    }
    expect(errorCode(await browser.send('post', `${D}/${id}/cancel`))).toBe('INVALID_TRANSITION');
    expect(errorCode(await browser.send('post', `${D}/${id}/publish`))).toBe('INVALID_TRANSITION');
  });
});

describe('schedule', () => {
  it('queues registration to open and close on time when published', async () => {
    const { browser } = await staff(collegeA);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    const now = Date.now();
    const opens = new Date(now + 24 * HOUR);
    const closes = new Date(now + 72 * HOUR);
    const { id } = await createDrive(browser, {
      ...complete(collegeA),
      registrationOpensAt: opens.toISOString(),
      registrationClosesAt: closes.toISOString(),
    });
    expect(driveJobs.filter((j) => j.payload.driveId === id)).toEqual([]);

    await browser.send('post', `${D}/${id}/publish`);
    expect(driveJobs.filter((j) => j.payload.driveId === id)).toEqual([
      {
        name: 'drive-open',
        jobId: `drive-open-${id}-${opens.getTime()}`,
        delayMs: 24 * HOUR,
        payload: { institutionId: collegeA.id, driveId: id, at: opens.getTime() },
      },
      {
        name: 'drive-close',
        jobId: `drive-close-${id}-${closes.getTime()}`,
        delayMs: 72 * HOUR,
        payload: { institutionId: collegeA.id, driveId: id, at: closes.getTime() },
      },
    ]);
  });

  it('reschedules when the dates change, and allows only date changes once published', async () => {
    const { browser } = await staff(collegeA);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    const { id } = await createDrive(browser, complete(collegeA));
    await browser.send('post', `${D}/${id}/publish`);

    const later = new Date(Date.now() + 96 * HOUR);
    const moved = await browser.send('patch', `${D}/${id}`, {
      registrationClosesAt: later.toISOString(),
    });
    expect(moved.status).toBe(200);
    const closeJobs = driveJobs.filter((j) => j.payload.driveId === id && j.name === 'drive-close');
    // A new job for the new time; the old one stays queued and finds the drive moved on.
    expect(closeJobs).toHaveLength(2);
    expect(closeJobs[0]?.jobId).not.toBe(closeJobs[1]?.jobId);
    expect(closeJobs[1]).toMatchObject({
      jobId: `drive-close-${id}-${later.getTime()}`,
      delayMs: 96 * HOUR,
    });

    const title = await browser.send('patch', `${D}/${id}`, { title: 'Renamed' });
    expect(errorCode(title)).toBe('DRIVE_NOT_EDITABLE');
    const backwards = await browser.send('patch', `${D}/${id}`, {
      registrationClosesAt: new Date(Date.now() + HOUR).toISOString(),
    });
    expect(backwards.status).toBe(400);

    await browser.send('post', `${D}/${id}/open`);
    const reopen = await browser.send('patch', `${D}/${id}`, { registrationOpensAt: inHours(1) });
    expect(errorCode(reopen)).toBe('DRIVE_NOT_EDITABLE');
  });

  it('opens straight away when published after the opening time', async () => {
    const { browser } = await staff(collegeA);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    const { id } = await createDrive(browser, {
      ...complete(collegeA),
      registrationOpensAt: new Date(Date.now() - HOUR).toISOString(),
    });
    await browser.send('post', `${D}/${id}/publish`);
    const open = driveJobs.find((j) => j.payload.driveId === id && j.name === 'drive-open');
    expect(open?.delayMs).toBe(-HOUR);
  });
});

describe('eligible count', () => {
  async function verifiedStudent(
    college: College,
    data: { cgpa: string; tenth: number; placementStatus?: 'UNPLACED' | 'OPTED_OUT' },
    status: 'VERIFIED' | 'SUBMITTED' = 'VERIFIED',
  ) {
    const user = await makeUser(college.id, { role: 'STUDENT' });
    const profile = await unscopedPrisma.studentProfile.create({
      data: {
        institutionId: college.id,
        userId: user.id,
        regNo: `R-${randomUUID().slice(0, 8)}`,
        departmentId: departments.get(college.id) ?? '',
        graduationYear: 2027,
        cgpa: data.cgpa,
        verificationStatus: status,
        placementStatus: data.placementStatus ?? 'UNPLACED',
      },
    });
    await unscopedPrisma.academicRecord.create({
      data: {
        institutionId: college.id,
        studentId: profile.id,
        level: 'TENTH',
        scoreType: 'PERCENTAGE',
        score: data.tenth,
        passingYear: 2021,
      },
    });
    return user;
  }

  it('counts verified students who meet the rules, with the reasons others do not', async () => {
    await verifiedStudent(collegeB, { cgpa: '8.10', tenth: 85 });
    await verifiedStudent(collegeB, { cgpa: '7.00', tenth: 70 });
    await verifiedStudent(collegeB, { cgpa: '6.90', tenth: 55 });
    await verifiedStudent(collegeB, { cgpa: '9.00', tenth: 90, placementStatus: 'OPTED_OUT' });
    await verifiedStudent(collegeB, { cgpa: '9.50', tenth: 95 }, 'SUBMITTED');

    const { browser } = await staff(collegeB);
    const { id } = await createDrive(browser, complete(collegeB));
    const res = await browser.send('get', `${D}/${id}/eligible-count`);
    expect(res.status).toBe(200);
    expect(res.body as EligibleCount).toEqual({
      eligible: 2,
      total: 4,
      reasons: [
        { code: 'CGPA_TOO_LOW', count: 1 },
        { code: 'TENTH_TOO_LOW', count: 1 },
        { code: 'OPTED_OUT', count: 1 },
      ],
    });
  });

  it('queues one notification for each eligible student when the drive is published', async () => {
    const fits = await verifiedStudent(collegeB, { cgpa: '8.50', tenth: 88 });
    const alsoFits = await verifiedStudent(collegeB, { cgpa: '7.20', tenth: 72 });
    const tooLow = await verifiedStudent(collegeB, { cgpa: '5.00', tenth: 50 });
    const { browser } = await staff(collegeB);
    const { id } = await createDrive(browser, complete(collegeB));

    // A draft tells nobody.
    const driveEvents = () =>
      unscopedPrisma.outboxEvent
        .findMany({ where: { institutionId: collegeB.id, type: 'DRIVE_PUBLISHED' } })
        .then((rows) => rows.filter((r) => (r.payload as { driveId: string }).driveId === id));
    expect(await driveEvents()).toHaveLength(0);

    expect((await browser.send('post', `${D}/${id}/publish`)).status).toBe(200);
    const told = (await driveEvents()).map((e) => (e.payload as { userId: string }).userId);
    expect(told).toContain(fits.id);
    expect(told).toContain(alsoFits.id);
    expect(told).not.toContain(tooLow.id);
    expect(new Set(told).size).toBe(told.length);
  });
});

describe('access', () => {
  it('needs drive permissions and a session', async () => {
    for (const role of ['STUDENT', 'RECRUITER'] as const) {
      const { browser } = await staff(collegeA, role);
      expect(errorCode(await browser.send('get', D)), role).toBe('FORBIDDEN');
      expect(errorCode(await browser.send('post', D, complete(collegeA))), role).toBe('FORBIDDEN');
    }
    expect((await new Browser(app).send('get', D)).status).toBe(401);
  });

  it('hides another college’s drives', async () => {
    const { browser } = await staff(collegeA);
    const { id } = await createDrive(browser, complete(collegeA));
    const { browser: b } = await staff(collegeB);
    expect((await b.send('get', `${D}/${id}`)).status).toBe(404);
    expect((await b.send('patch', `${D}/${id}`, { title: 'Mine' })).status).toBe(404);
    expect((await b.send('post', `${D}/${id}/publish`)).status).toBe(404);
    expect((await b.send('get', `${D}/${id}/eligible-count`)).status).toBe(404);
    const list = (await b.send('get', D)).body as { data: { id: string }[] };
    expect(list.data.some((d) => d.id === id)).toBe(false);
  });

  it('isolates the repository by tenant', async () => {
    await expectTenantIsolation((db) => {
      const repo = createDrivesRepository(db);
      return {
        create: async () => {
          const company = await db.company.create({
            data: {
              name: `Iso ${randomUUID()}`,
              createdById: 'tester',
            } as Prisma.CompanyUncheckedCreateInput,
          });
          const row = await db.drive.create({
            data: {
              companyId: company.id,
              title: 'Isolated',
              type: 'FULL_TIME',
              mode: 'ON_CAMPUS',
              createdById: 'tester',
            } as Prisma.DriveUncheckedCreateInput,
          });
          return { id: row.id };
        },
        read: (id) => repo.find(id),
        update: (id) => db.drive.update({ where: { id }, data: { title: 'changed' } }),
        remove: (id) => db.drive.delete({ where: { id } }),
      };
    });
  });
});

describe('calendar', () => {
  it('lists registration dates and rounds in the range, in time order', async () => {
    const { browser } = await staff(collegeB);
    const base = Date.parse('2031-03-01T00:00:00Z');
    const at = (days: number) => new Date(base + days * 24 * HOUR).toISOString();
    const shown = await createDrive(browser, {
      ...complete(collegeB),
      title: 'Calendar drive',
      registrationOpensAt: at(2),
      registrationClosesAt: at(9),
      rounds: [
        { name: 'Test', type: 'APTITUDE', scheduledAt: at(12) },
        { name: 'Interview', type: 'HR', scheduledAt: at(40) },
      ],
    });
    const cancelled = await createDrive(browser, {
      ...complete(collegeB),
      title: 'Cancelled drive',
      registrationOpensAt: at(3),
      registrationClosesAt: at(4),
    });
    await browser.send('post', `${D}/${cancelled.id}/cancel`);

    const res = await browser.send('get', `${D}/calendar?from=${at(0)}&to=${at(31)}`);
    expect(res.status).toBe(200);
    const items = (
      res.body as {
        data: { driveId: string; kind: string; at: string; roundName: string | null }[];
      }
    ).data;
    expect(items.map((i) => [i.driveId, i.kind, i.at, i.roundName])).toEqual([
      [shown.id, 'REGISTRATION_OPENS', at(2), null],
      [shown.id, 'REGISTRATION_CLOSES', at(9), null],
      [shown.id, 'ROUND', at(12), 'Test'],
    ]);

    // Another college sees none of it.
    const { browser: a } = await staff(collegeA);
    const other = await a.send('get', `${D}/calendar?from=${at(0)}&to=${at(31)}`);
    expect((other.body as { data: unknown[] }).data).toEqual([]);
  });

  it('refuses a backwards or overlong range', async () => {
    const { browser } = await staff(collegeA);
    const from = '2031-01-01T00:00:00Z';
    for (const to of ['2030-12-01T00:00:00Z', '2031-03-15T00:00:00Z']) {
      expect((await browser.send('get', `${D}/calendar?from=${from}&to=${to}`)).status).toBe(400);
    }
  });
});
