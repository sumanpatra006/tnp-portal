import { randomUUID } from 'node:crypto';
import { forTenant, type ApplicationStatus, type ExportFormat, type ExportType } from '@tnp/db';
import { createTestTenant, dropTenants } from '@tnp/db/testing';
import { EXPORT_JOB_NAMES, PII_MASK } from '@tnp/shared';
import type { Job } from 'bullmq';
import ExcelJS from 'exceljs';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createExportProcessor } from './export.js';

const files = new Map<string, Buffer>();
const process_ = createExportProcessor({
  storage: {
    get: (key) => Promise.resolve(files.get(key) ?? Buffer.alloc(0)),
    getIfExists: (key) => Promise.resolve(files.get(key) ?? null),
    put: (key, body) => {
      files.set(key, body);
      return Promise.resolve();
    },
    delete: (key) => {
      files.delete(key);
      return Promise.resolve();
    },
  },
  logger: pino({ level: 'silent' }),
});

const LPA = 10_000_000;
let college = '';
let other = '';
let driveId = '';
let jobProfileId = '';
let departmentId = '';

/** One student with an application in `status`; the resume snapshot is a stand-in PDF. */
async function applicant(institutionId: string, name: string, status: ApplicationStatus) {
  const db = forTenant(institutionId);
  const suffix = randomUUID().slice(0, 8);
  const user = await db.user.create({
    data: {
      email: `${suffix}@college.test`,
      name,
      phone: '+91 90000 00000',
      role: 'STUDENT',
      status: 'ACTIVE',
    } as never,
  });
  const student = await db.studentProfile.create({
    data: {
      userId: user.id,
      regNo: `R-${suffix}`,
      departmentId,
      graduationYear: 2027,
      cgpa: '8.5',
    } as never,
  });
  const application = await db.application.create({
    data: { studentId: student.id, driveId, jobProfileId, status } as never,
  });
  const resumeFile = await db.resumeFile.create({
    data: {
      studentId: student.id,
      dataHash: suffix,
      data: {},
      status: 'READY',
      storageKey: `${institutionId}/resumes/${suffix}.pdf`,
    } as never,
  });
  files.set(resumeFile.storageKey ?? '', Buffer.from(`%PDF-1.4 ${name}`));
  await db.resumeSnapshot.create({
    data: { applicationId: application.id, profileData: {}, resumeFileId: resumeFile.id } as never,
  });
  return { student, application };
}

beforeAll(async () => {
  [college, other] = await Promise.all([createTestTenant(), createTestTenant()]);
  const db = forTenant(college);
  const department = await db.department.create({
    data: { code: 'CSE', name: 'Computer Science' } as never,
  });
  departmentId = department.id;
  const company = await db.company.create({
    data: { name: 'Acme', createdById: 'seed' } as never,
  });
  const drive = await db.drive.create({
    data: {
      companyId: company.id,
      title: 'Graduate Engineer',
      type: 'FULL_TIME',
      mode: 'ON_CAMPUS',
      status: 'IN_PROGRESS',
      createdById: 'seed',
      jobProfiles: { create: [{ institutionId: college, title: 'Engineer', ctcPaise: 12 * LPA }] },
    } as never,
    include: { jobProfiles: true },
  });
  driveId = drive.id;
  jobProfileId = drive.jobProfiles[0]?.id ?? '';

  await applicant(college, 'Asha Rao', 'SELECTED');
  await applicant(college, 'Bilal Khan', 'SHORTLISTED');
  await applicant(college, 'Chitra Devi', 'APPLIED');
  // Took themselves out: never exported.
  await applicant(college, 'Dev Patel', 'WITHDRAWN');
}, 60_000);

afterAll(() => dropTenants([college, other]));

/** Queues an export row and runs the processor over it, as the API and worker would. */
async function run(over: {
  type: ExportType;
  format: ExportFormat;
  columns?: string[];
  includePii?: boolean;
  institutionId?: string;
}) {
  const institutionId = over.institutionId ?? college;
  const db = forTenant(institutionId);
  const row = await db.exportJob.create({
    data: {
      type: over.type,
      format: over.format,
      columns: over.columns ?? [],
      includePii: over.includePii ?? false,
      createdById: 'seed',
      ...(over.type === 'STUDENTS' ? {} : { driveId }),
    } as never,
  });
  await process_({
    name: EXPORT_JOB_NAMES.build,
    data: { exportJobId: row.id, institutionId },
    attemptsMade: 0,
    opts: { attempts: 1 },
  } as Job);
  const after = await db.exportJob.findFirstOrThrow({ where: { id: row.id } });
  return { job: after, body: files.get(after.fileKey ?? '') ?? Buffer.alloc(0) };
}

const lines = (body: Buffer) => body.toString('utf8').split('\r\n');

describe('export processor', () => {
  it('withholds personal columns unless they were asked for', async () => {
    const columns = ['regNo', 'name', 'email', 'phone'];
    const masked = await run({ type: 'APPLICANTS', format: 'CSV', columns });
    expect(masked.job.status).toBe('READY');
    expect(masked.job.rowCount).toBe(3);
    const row = lines(masked.body).find((l) => l.includes('Asha Rao')) ?? '';
    expect(row).toContain(PII_MASK);
    expect(row).not.toContain('@college.test');
    expect(row).not.toContain('90000');

    const opted = await run({ type: 'APPLICANTS', format: 'CSV', columns, includePii: true });
    const open = lines(opted.body).find((l) => l.includes('Asha Rao')) ?? '';
    expect(open).toContain('@college.test');
    expect(open).toContain('+91 90000 00000');
    expect(open).not.toContain(PII_MASK);
  });

  it('exports only the applicants the type is about, never a withdrawn one', async () => {
    const columns = ['name', 'applicationStatus'];
    const everyone = await run({ type: 'APPLICANTS', format: 'CSV', columns });
    expect(everyone.job.rowCount).toBe(3);
    expect(everyone.body.toString()).not.toContain('Dev Patel');

    const selected = await run({ type: 'SELECTED', format: 'CSV', columns });
    expect(selected.job.rowCount).toBe(1);
    expect(selected.body.toString()).toContain('Asha Rao');

    const shortlisted = await run({ type: 'SHORTLISTED', format: 'CSV', columns });
    expect(shortlisted.body.toString()).toContain('Bilal Khan');
    expect(shortlisted.body.toString()).not.toContain('Asha Rao');

    const interested = await run({ type: 'INTERESTED', format: 'CSV', columns });
    expect(interested.body.toString()).toContain('Chitra Devi');
    expect(interested.body.toString()).not.toContain('Bilal Khan');
  });

  it('heads the sheet with column labels and carries the drive figures', async () => {
    const { job, body } = await run({
      type: 'SELECTED',
      format: 'CSV',
      columns: ['regNo', 'department', 'cgpa', 'jobProfile', 'ctc'],
    });
    const [header, first] = lines(body);
    expect(header).toBe('Registration number,Department,CGPA,Role,CTC');
    expect(first).toContain('CSE');
    expect(first).toContain('8.5');
    expect(first).toContain('12 LPA');
    expect(job.fileName).toMatch(/^selected-\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it('writes a real workbook for xlsx', async () => {
    const { job, body } = await run({
      type: 'APPLICANTS',
      format: 'XLSX',
      columns: ['regNo', 'name'],
    });
    expect(job.fileName).toMatch(/\.xlsx$/);
    const book = new ExcelJS.Workbook();
    // exceljs declares its own Buffer, which @types/node 22's generic Buffer does not satisfy.
    await book.xlsx.load(body as unknown as Parameters<typeof book.xlsx.load>[0]);
    const sheet = book.worksheets[0];
    expect(sheet?.getRow(1).getCell(1).value).toBe('Registration number');
    // Header plus the three applicants.
    expect(sheet?.rowCount).toBe(4);
  });

  it('zips the applicants’ snapshot resumes', async () => {
    const { job, body } = await run({ type: 'APPLICANTS', format: 'ZIP' });
    expect(job.status).toBe('READY');
    expect(job.fileName).toMatch(/-resumes\.zip$/);
    expect(job.rowCount).toBe(3);
    // A ZIP starts "PK", and each entry name is in the central directory near the end.
    expect(body.subarray(0, 2).toString()).toBe('PK');
    expect(body.toString('latin1')).toContain('Asha-Rao.pdf');
    expect(body.toString('latin1')).not.toContain('Dev-Patel.pdf');
  });

  // Raw access to another college's rows would be the worst kind of leak in an export.
  it('builds nothing for a college that does not own the drive', async () => {
    const { job, body } = await run({
      type: 'APPLICANTS',
      format: 'CSV',
      columns: ['regNo', 'name'],
      institutionId: other,
    });
    expect(job.status).toBe('READY');
    expect(job.rowCount).toBe(0);
    expect(body.toString()).not.toContain('Asha Rao');
  });
});
