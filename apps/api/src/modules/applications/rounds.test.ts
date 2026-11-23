import { randomUUID } from 'node:crypto';
import { unscopedPrisma, type DriveStatus } from '@tnp/db';
import type { DriveApplicantsDto, RoundResultsResponse } from '@tnp/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';

const { app, queued } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();

type College = { id: string; slug: string };
const ids = { dept: new Map<string, string>(), company: new Map<string, string>() };

beforeAll(async () => {
  for (const college of [collegeA, collegeB]) {
    const d = await unscopedPrisma.department.create({
      data: { institutionId: college.id, code: 'CSE', name: 'CSE' },
    });
    ids.dept.set(college.id, d.id);
    const c = await unscopedPrisma.company.create({
      data: { institutionId: college.id, name: 'Rounds Co', createdById: 'seed' },
    });
    ids.company.set(college.id, c.id);
  }
});

async function staff(college: College, role: 'TNP_STAFF' | 'STUDENT' = 'TNP_STAFF') {
  const user = await makeUser(college.id, { role });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  return { browser, user };
}

/** A drive with `roundNames` rounds and `n` applicants (reg nos returned in order). */
async function drive(
  college: College,
  roundNames: string[],
  n: number,
  status: DriveStatus = 'IN_PROGRESS',
) {
  const d = await unscopedPrisma.drive.create({
    data: {
      institutionId: college.id,
      companyId: ids.company.get(college.id) ?? '',
      title: `Rounds ${randomUUID().slice(0, 6)}`,
      type: 'FULL_TIME',
      mode: 'ON_CAMPUS',
      status,
      createdById: 'seed',
      jobProfiles: { create: [{ institutionId: college.id, title: 'Engineer' }] },
      rounds: {
        create: roundNames.map((name, i) => ({
          institutionId: college.id,
          sequence: i + 1,
          name,
          type: 'TECHNICAL' as const,
          isFinal: i === roundNames.length - 1,
        })),
      },
    },
    include: { jobProfiles: true, rounds: { orderBy: { sequence: 'asc' } } },
  });
  const applications: { id: string; regNo: string }[] = [];
  for (let i = 0; i < n; i++) {
    const user = await makeUser(college.id, { role: 'STUDENT' });
    const regNo = `RR-${randomUUID().slice(0, 8)}`;
    const p = await unscopedPrisma.studentProfile.create({
      data: {
        institutionId: college.id,
        userId: user.id,
        regNo,
        departmentId: ids.dept.get(college.id) ?? '',
        graduationYear: 2027,
        cgpa: '8.00',
      },
    });
    const a = await unscopedPrisma.application.create({
      data: {
        institutionId: college.id,
        studentId: p.id,
        driveId: d.id,
        jobProfileId: d.jobProfiles[0]?.id ?? '',
      },
    });
    applications.push({ id: a.id, regNo });
  }
  return { id: d.id, rounds: d.rounds.map((r) => r.id), applications };
}

const statusOf = async (id: string) =>
  (await unscopedPrisma.application.findUniqueOrThrow({ where: { id } })).status;
const result = (res: { body: unknown }) => res.body as RoundResultsResponse;

describe('round results', () => {
  it('moves applicants through two rounds: shortlisted, then selected or rejected', async () => {
    const { browser, user } = await staff(collegeA);
    const d = await drive(collegeA, ['Coding test', 'HR interview'], 4);
    const [a, b, c, x] = d.applications.map((r) => r.id) as [string, string, string, string];
    const [r1, r2] = d.rounds as [string, string];
    const record = (round: string, applicationIds: string[], outcome: string) =>
      browser.send('post', `/api/v1/rounds/${round}/results`, { applicationIds, outcome });

    expect(result(await record(r1, [a, b, c], 'QUALIFIED'))).toEqual({
      recorded: [a, b, c],
      skipped: [],
    });
    await record(r1, [x], 'REJECTED');
    expect(await statusOf(a)).toBe('SHORTLISTED');
    expect(await statusOf(x)).toBe('REJECTED');

    // Round 2 is final: qualified selects, absent and rejected reject.
    await record(r2, [a], 'QUALIFIED');
    await record(r2, [b], 'ABSENT');
    await record(r2, [c], 'REJECTED');
    expect([await statusOf(a), await statusOf(b), await statusOf(c)]).toEqual([
      'SELECTED',
      'REJECTED',
      'REJECTED',
    ]);
    const history = await unscopedPrisma.applicationEvent.findMany({
      where: { applicationId: a },
      orderBy: { createdAt: 'asc' },
    });
    expect(history.map((e) => [e.event, e.toStatus, e.note])).toEqual([
      ['SHORTLIST', 'SHORTLISTED', 'Coding test: qualified'],
      ['START_ROUNDS', 'IN_ROUNDS', 'HR interview: qualified'],
      ['SELECT', 'SELECTED', 'HR interview: qualified'],
    ]);
    expect(history.every((e) => e.actorId === user.id)).toBe(true);
    // One ROUND_RESULT per recorded result, for the student to be told.
    const told = await unscopedPrisma.outboxEvent.findMany({
      where: { institutionId: collegeA.id, type: 'ROUND_RESULT' },
    });
    const forA = told.filter((e) => (e.payload as { applicationId: string }).applicationId === a);
    expect(forA.map((e) => (e.payload as { outcome: string }).outcome)).toEqual([
      'QUALIFIED',
      'QUALIFIED',
    ]);

    // Out of the running, already recorded, or not in the round yet.
    expect(result(await record(r2, [x, a], 'QUALIFIED')).skipped).toEqual([
      { id: x, reason: 'The application is no longer in the running.' },
      { id: a, reason: 'The application is no longer in the running.' },
    ]);
    expect(
      await unscopedPrisma.auditLog.count({ where: { action: 'round.results', actorId: user.id } }),
    ).toBe(5);
  });

  it('keeps applicants in rounds through a middle round', async () => {
    const { browser } = await staff(collegeA);
    const d = await drive(collegeA, ['Aptitude', 'Technical', 'HR'], 2);
    const [a, b] = d.applications.map((r) => r.id) as [string, string];
    const [r1, r2, r3] = d.rounds as [string, string, string];
    const record = (round: string, id: string) =>
      browser.send('post', `/api/v1/rounds/${round}/results`, {
        applicationIds: [id],
        outcome: 'QUALIFIED',
      });

    expect(result(await record(r2, a)).skipped).toEqual([
      { id: a, reason: 'The applicant is not in this round.' },
    ]);
    await record(r1, a);
    await record(r2, a);
    expect(await statusOf(a)).toBe('IN_ROUNDS');
    expect(result(await record(r2, a)).skipped).toEqual([
      { id: a, reason: 'This round already has a result for the applicant.' },
    ]);
    await record(r3, a);
    expect(await statusOf(a)).toBe('SELECTED');
    expect(await statusOf(b)).toBe('APPLIED');
  });

  it('skips applicants of other drives and refuses before the rounds start', async () => {
    const { browser } = await staff(collegeA);
    const d = await drive(collegeA, ['Interview'], 1);
    const other = await drive(collegeA, ['Interview'], 1);
    const res = await browser.send('post', `/api/v1/rounds/${d.rounds[0]}/results`, {
      applicationIds: [other.applications[0]?.id],
      outcome: 'QUALIFIED',
    });
    expect(result(res).skipped).toEqual([
      { id: other.applications[0]?.id, reason: 'Not an application to this drive.' },
    ]);

    const closed = await drive(collegeA, ['Interview'], 1, 'REGISTRATION_CLOSED');
    const early = await browser.send('post', `/api/v1/rounds/${closed.rounds[0]}/results`, {
      applicationIds: [closed.applications[0]?.id],
      outcome: 'QUALIFIED',
    });
    expect(errorCode(early)).toBe('INVALID_TRANSITION');

    const started = await browser.send('post', `/api/v1/drives/${closed.id}/start-rounds`);
    expect(started.status).toBe(200);
    expect((started.body as { drive: { status: string } }).drive.status).toBe('IN_PROGRESS');
    expect(errorCode(await browser.send('post', `/api/v1/drives/${closed.id}/start-rounds`))).toBe(
      'INVALID_TRANSITION',
    );
  });
});

describe('applicants', () => {
  it('lists a drive’s applicants with their results and per-round counts', async () => {
    const { browser } = await staff(collegeA);
    const d = await drive(collegeA, ['Coding test', 'HR interview'], 3);
    const [a, b, c] = d.applications.map((r) => r.id) as [string, string, string];
    const [r1, r2] = d.rounds as [string, string];
    await browser.send('post', `/api/v1/rounds/${r1}/results`, {
      applicationIds: [a, b],
      outcome: 'QUALIFIED',
      remarks: 'Strong',
    });
    await browser.send('post', `/api/v1/rounds/${r1}/results`, {
      applicationIds: [c],
      outcome: 'REJECTED',
    });

    const res = await browser.send('get', `/api/v1/drives/${d.id}/applications`);
    const body = res.body as DriveApplicantsDto;
    expect(body.total).toBe(3);
    expect(body.rounds).toEqual([
      {
        id: r1,
        sequence: 1,
        name: 'Coding test',
        isFinal: false,
        waiting: 0,
        qualified: 2,
        out: 1,
      },
      {
        id: r2,
        sequence: 2,
        name: 'HR interview',
        isFinal: true,
        waiting: 2,
        qualified: 0,
        out: 0,
      },
    ]);
    expect(body.data.find((x) => x.id === a)).toMatchObject({
      status: 'SHORTLISTED',
      currentRoundId: r2,
      student: { regNo: d.applications[0]?.regNo, departmentCode: 'CSE', cgpa: 8 },
      jobProfile: { title: 'Engineer' },
      results: [{ roundId: r1, outcome: 'QUALIFIED', remarks: 'Strong' }],
    });

    const waiting = (await browser.send('get', `/api/v1/drives/${d.id}/applications?roundId=${r2}`))
      .body as DriveApplicantsDto;
    expect(waiting.data.map((x) => x.id).sort()).toEqual([a, b].sort());
    const rejected = (
      await browser.send('get', `/api/v1/drives/${d.id}/applications?status=REJECTED`)
    ).body as DriveApplicantsDto;
    expect(rejected.data.map((x) => x.id)).toEqual([c]);
    const page = (await browser.send('get', `/api/v1/drives/${d.id}/applications?limit=2`))
      .body as DriveApplicantsDto;
    expect(page.data).toHaveLength(2);
    expect(page.nextCursor).not.toBeNull();
  });
});

describe('results import', () => {
  it('stores the CSV and queues its check for that round only', async () => {
    const { browser } = await staff(collegeA);
    const d = await drive(collegeA, ['Interview'], 1);
    const round = d.rounds[0] ?? '';
    const res = await browser.upload(`/api/v1/rounds/${round}/results/import`, {
      body: Buffer.from(`reg_no,outcome\n${d.applications[0]?.regNo},QUALIFIED\n`),
      name: 'results.csv',
      type: 'text/csv',
    });
    expect(res.status).toBe(202);
    const { id } = (res.body as { import: { id: string } }).import;
    const job = await unscopedPrisma.importJob.findUniqueOrThrow({ where: { id } });
    expect(job).toMatchObject({ type: 'ROUND_RESULTS', roundId: round, status: 'UPLOADED' });
    expect(queued.some((q) => q.payload.importJobId === id)).toBe(true);

    expect((await browser.send('get', `/api/v1/rounds/${round}/results/import/${id}`)).status).toBe(
      200,
    );
    // Seen only through its own round, never as a student-list import.
    const other = await drive(collegeA, ['Interview'], 0);
    expect(
      (await browser.send('get', `/api/v1/rounds/${other.rounds[0]}/results/import/${id}`)).status,
    ).toBe(404);
    expect((await browser.send('get', `/api/v1/imports/${id}`)).status).toBe(404);
    expect(
      errorCode(await browser.send('post', `/api/v1/rounds/${round}/results/import/${id}/confirm`)),
    ).toBe('CONFLICT');
  });
});

describe('access', () => {
  it('needs application:manage and stays inside the college', async () => {
    const d = await drive(collegeA, ['Interview'], 1);
    const { browser: student } = await staff(collegeA, 'STUDENT');
    expect(errorCode(await student.send('get', `/api/v1/drives/${d.id}/applications`))).toBe(
      'FORBIDDEN',
    );
    const { browser: other } = await staff(collegeB);
    expect((await other.send('get', `/api/v1/drives/${d.id}/applications`)).status).toBe(404);
    const res = await other.send('post', `/api/v1/rounds/${d.rounds[0]}/results`, {
      applicationIds: [d.applications[0]?.id],
      outcome: 'QUALIFIED',
    });
    expect(res.status).toBe(404);
    expect(await statusOf(d.applications[0]?.id ?? '')).toBe('APPLIED');
  });
});

describe('bulk speed', () => {
  it('records one outcome for 200 applicants in under 2 s', async () => {
    const { browser } = await staff(collegeB);
    const d = await drive(collegeB, ['Coding test', 'Interview'], 200);
    const started = performance.now();
    const res = await browser.send('post', `/api/v1/rounds/${d.rounds[0]}/results`, {
      applicationIds: d.applications.map((a) => a.id),
      outcome: 'QUALIFIED',
    });
    const ms = performance.now() - started;
    expect(result(res).recorded).toHaveLength(200);
    expect(ms).toBeLessThan(2000);
    expect(await statusOf(d.applications[199]?.id ?? '')).toBe('SHORTLISTED');
  }, 120_000);
});
