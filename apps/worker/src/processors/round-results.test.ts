import { randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { createTestTenant, dropTenants } from '@tnp/db/testing';
import type { Job } from 'bullmq';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createImportProcessor } from './import.js';

const files = new Map<string, Buffer>();
const run = createImportProcessor({
  storage: {
    get: (key) => Promise.resolve(files.get(key) ?? Buffer.alloc(0)),
    getIfExists: (key) => Promise.resolve(files.get(key) ?? null),
    put: (key, body) => {
      files.set(key, body);
      return Promise.resolve();
    },
    delete: () => Promise.resolve(),
  },
  logger: pino({ level: 'silent' }),
});

let institutionId = '';
let rounds: string[] = [];
const regNos: string[] = [];
const applications: string[] = [];
let withdrawnRegNo = '';

beforeAll(async () => {
  institutionId = await createTestTenant();
  const dept = await unscopedPrisma.department.create({
    data: { institutionId, code: 'CSE', name: 'CSE' },
  });
  const company = await unscopedPrisma.company.create({
    data: { institutionId, name: 'CSV Co', createdById: 't' },
  });
  const drive = await unscopedPrisma.drive.create({
    data: {
      institutionId,
      companyId: company.id,
      title: 'CSV drive',
      type: 'FULL_TIME',
      mode: 'ON_CAMPUS',
      status: 'IN_PROGRESS',
      createdById: 't',
      jobProfiles: { create: [{ institutionId, title: 'Engineer' }] },
      rounds: {
        create: [
          { institutionId, sequence: 1, name: 'Test', type: 'CODING' },
          { institutionId, sequence: 2, name: 'Interview', type: 'HR', isFinal: true },
        ],
      },
    },
    include: { jobProfiles: true, rounds: { orderBy: { sequence: 'asc' } } },
  });
  rounds = drive.rounds.map((r) => r.id);
  for (let i = 0; i < 4; i++) {
    const user = await unscopedPrisma.user.create({
      data: { institutionId, email: `${randomUUID()}@x.test`, name: 'S', role: 'STUDENT' },
    });
    const regNo = `CSV-${i}`;
    const profile = await unscopedPrisma.studentProfile.create({
      data: { institutionId, userId: user.id, regNo, departmentId: dept.id, graduationYear: 2027 },
    });
    const a = await unscopedPrisma.application.create({
      data: {
        institutionId,
        studentId: profile.id,
        driveId: drive.id,
        jobProfileId: drive.jobProfiles[0]?.id ?? '',
        status: i === 3 ? 'WITHDRAWN' : 'APPLIED',
      },
    });
    regNos.push(regNo);
    applications.push(a.id);
  }
  withdrawnRegNo = regNos[3] ?? '';
}, 30_000);

afterAll(() => dropTenants([institutionId]));

async function importCsv(roundId: string, csv: string) {
  const fileKey = `institutions/${institutionId}/imports/${randomUUID()}.csv`;
  files.set(fileKey, Buffer.from(csv));
  const job = await unscopedPrisma.importJob.create({
    data: {
      institutionId,
      type: 'ROUND_RESULTS',
      roundId,
      fileKey,
      createdById: 'staff-1',
    },
  });
  const step = (name: string) =>
    run({
      id: randomUUID(),
      name,
      data: { institutionId, importJobId: job.id },
      attemptsMade: 0,
      opts: {},
    } as unknown as Job);
  return { id: job.id, step };
}

const job = (id: string) => unscopedPrisma.importJob.findUniqueOrThrow({ where: { id } });
const status = async (i: number) =>
  (await unscopedPrisma.application.findUniqueOrThrow({ where: { id: applications[i] ?? '' } }))
    .status;

describe('round results import', () => {
  it('reports every problem, unknown registration numbers included, and records the rest', async () => {
    const csv = [
      'reg_no,outcome,remarks',
      `${regNos[0]},qualified,Good`,
      `${regNos[1]},REJECTED,`,
      `${regNos[0]},QUALIFIED,`,
      'NOBODY-99,QUALIFIED,',
      `${regNos[2]},PASSED,`,
      `${withdrawnRegNo},QUALIFIED,`,
      '',
    ].join('\n');
    const { id, step } = await importCsv(rounds[0] ?? '', csv);
    await step('validate');
    const preview = await job(id);
    expect(preview).toMatchObject({
      status: 'PREVIEW_READY',
      totalRows: 6,
      validRows: 2,
      errorRows: 4,
    });
    expect(preview.errorPreview).toEqual([
      { line: 4, field: 'reg_no', message: 'This registration number is on an earlier row too.' },
      {
        line: 5,
        field: 'reg_no',
        message: 'No applicant to this drive has this registration number.',
      },
      { line: 6, field: 'outcome', message: 'Use QUALIFIED, REJECTED or ABSENT.' },
      { line: 7, field: 'reg_no', message: 'Their application is no longer in the running.' },
    ]);
    const report = files.get(preview.errorReportKey ?? '')?.toString() ?? '';
    expect(report).toContain('NOBODY-99');

    // Nothing changes until it is confirmed.
    expect(await status(0)).toBe('APPLIED');
    await unscopedPrisma.importJob.update({ where: { id }, data: { status: 'IMPORTING' } });
    await step('confirm');
    expect((await job(id)).status).toBe('DONE');
    expect([await status(0), await status(1), await status(2)]).toEqual([
      'SHORTLISTED',
      'REJECTED',
      'APPLIED',
    ]);
    const recorded = await unscopedPrisma.roundResult.findMany({
      where: { roundId: rounds[0] },
      orderBy: { outcome: 'asc' },
    });
    expect(recorded.map((r) => [r.applicationId, r.outcome, r.remarks, r.recordedById])).toEqual([
      [applications[0], 'QUALIFIED', 'Good', 'staff-1'],
      [applications[1], 'REJECTED', null, 'staff-1'],
    ]);
    // Each recorded result is queued for the student's notification, in the same transaction.
    const told = await unscopedPrisma.outboxEvent.findMany({ where: { type: 'ROUND_RESULT' } });
    expect(told.map((e) => e.payload)).toEqual(
      expect.arrayContaining([
        { applicationId: applications[0], roundId: rounds[0], outcome: 'QUALIFIED' },
        { applicationId: applications[1], roundId: rounds[0], outcome: 'REJECTED' },
      ]),
    );
  });

  it('selects through the final round, and does not record twice', async () => {
    const { id, step } = await importCsv(
      rounds[1] ?? '',
      `reg_no,outcome\n${regNos[0]},QUALIFIED\n`,
    );
    await step('validate');
    await unscopedPrisma.importJob.update({ where: { id }, data: { status: 'IMPORTING' } });
    await step('confirm');
    expect(await status(0)).toBe('SELECTED');

    const again = await importCsv(rounds[1] ?? '', `reg_no,outcome\n${regNos[0]},QUALIFIED\n`);
    await again.step('validate');
    expect(await job(again.id)).toMatchObject({ validRows: 0, errorRows: 1 });
  });

  it('fails a file without the needed columns', async () => {
    const { id, step } = await importCsv(rounds[0] ?? '', 'name,result\nA,QUALIFIED\n');
    await step('validate');
    expect(await job(id)).toMatchObject({
      status: 'FAILED',
      errorPreview: [{ line: 1, field: 'file', message: 'Missing columns: reg_no, outcome.' }],
    });
  });
});
