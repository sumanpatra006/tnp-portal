import { randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import type { ExportJobDto, Paginated } from '@tnp/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';

const { app, exportJobs } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();

type College = { id: string; slug: string };
const drives = new Map<string, string>();
const officers = new Map<string, Browser>();
const officer = (college: College) => officers.get(college.id) as Browser;

beforeAll(async () => {
  for (const college of [collegeA, collegeB]) {
    const company = await unscopedPrisma.company.create({
      data: { institutionId: college.id, name: 'Acme', createdById: 'seed' },
    });
    const drive = await unscopedPrisma.drive.create({
      data: {
        institutionId: college.id,
        companyId: company.id,
        title: 'Graduate Engineer',
        type: 'FULL_TIME',
        mode: 'ON_CAMPUS',
        status: 'IN_PROGRESS',
        createdById: 'seed',
      },
    });
    drives.set(college.id, drive.id);
    // Signing in once: the API rate-limits sign-in per address and account.
    const user = await makeUser(college.id, { role: 'TNP_OFFICER', twoFactor: true });
    const browser = new Browser(app);
    await browser.signIn(user, college.slug);
    officers.set(college.id, browser);
  }
}, 120_000);

const body = (res: { body: unknown }) => (res.body as { export: ExportJobDto }).export;
const ask = (college: College, over: Record<string, unknown> = {}) =>
  officer(college).send('post', '/api/v1/exports', {
    type: 'selected',
    format: 'csv',
    driveId: drives.get(college.id),
    columns: ['regNo', 'name'],
    ...over,
  });

describe('POST /exports', () => {
  it('records the request, queues it, and audits the columns asked for', async () => {
    const res = await ask(collegeA, { columns: ['regNo', 'name', 'email'], includePii: true });
    expect(res.status).toBe(202);
    const job = body(res);
    expect(job).toMatchObject({
      type: 'selected',
      format: 'csv',
      status: 'QUEUED',
      columns: ['regNo', 'name', 'email'],
      includePii: true,
      driveTitle: 'Graduate Engineer',
    });
    const queued = exportJobs.find((j) => j.payload.exportJobId === job.id);
    expect(queued).toBeDefined();
    // BullMQ refuses a job id containing ":", and rejects the enqueue rather than the job.
    expect(queued?.jobId).not.toContain(':');

    const audit = await unscopedPrisma.auditLog.findFirst({
      where: { action: 'export.create', entityId: job.id },
    });
    // Who released which columns, and whether personal data went with them.
    expect(audit?.after).toMatchObject({ columns: ['regNo', 'name', 'email'], includePii: true });
  });

  it('masks personal columns unless they are asked for', async () => {
    expect(body(await ask(collegeA)).includePii).toBe(false);
  });

  it('takes only whitelisted columns', async () => {
    expect(errorCode(await ask(collegeA, { columns: ['passwordHash'] }))).toBe('VALIDATION_FAILED');
    expect(errorCode(await ask(collegeA, { columns: [] }))).toBe('VALIDATION_FAILED');
    // A drive column on a student list would be empty in every row.
    const onStudents = await ask(collegeA, {
      type: 'students',
      driveId: undefined,
      columns: ['regNo', 'appliedAt'],
    });
    expect(errorCode(onStudents)).toBe('VALIDATION_FAILED');
  });

  it('needs a drive for everything but a student list', async () => {
    expect(errorCode(await ask(collegeA, { driveId: undefined }))).toBe('VALIDATION_FAILED');
    const students = await ask(collegeA, { type: 'students', driveId: undefined });
    expect(students.status).toBe(202);
    expect(body(students).driveTitle).toBeNull();
  });

  it('asks for a resume ZIP without columns', async () => {
    const res = await ask(collegeA, { format: 'zip', columns: undefined });
    expect(res.status).toBe(202);
    expect(body(res).columns).toEqual([]);
    const onStudents = await ask(collegeA, {
      type: 'students',
      driveId: undefined,
      format: 'zip',
      columns: undefined,
    });
    expect(errorCode(onStudents)).toBe('VALIDATION_FAILED');
  });

  it('refuses a drive belonging to another college', async () => {
    const res = await ask(collegeA, { driveId: drives.get(collegeB.id) });
    expect(res.status).toBe(404);
  });

  it('is refused without export:create', async () => {
    const staff = await makeUser(collegeA.id, { role: 'TNP_STAFF' });
    const browser = new Browser(app);
    await browser.signIn(staff, collegeA.slug);
    const res = await browser.send('post', '/api/v1/exports', {
      type: 'students',
      format: 'csv',
      columns: ['regNo'],
    });
    expect(res.status).toBe(403);
  });
});

describe('reading exports', () => {
  it('lists only this college’s exports, and hides another college’s by id', async () => {
    const mine = body(await ask(collegeA));
    const theirs = body(await ask(collegeB));

    const list = await officer(collegeA).send('get', '/api/v1/exports');
    const ids = (list.body as Paginated<ExportJobDto>).data.map((e) => e.id);
    expect(ids).toContain(mine.id);
    expect(ids).not.toContain(theirs.id);

    expect((await officer(collegeA).send('get', `/api/v1/exports/${theirs.id}`)).status).toBe(404);
    const download = await officer(collegeA).send('get', `/api/v1/exports/${theirs.id}/download`);
    expect(download.status).toBe(404);
  });

  it('hands out a link only once the file exists', async () => {
    const job = body(await ask(collegeA));
    expect(
      errorCode(await officer(collegeA).send('get', `/api/v1/exports/${job.id}/download`)),
    ).toBe('CONFLICT');

    const fileName = `selected-${randomUUID().slice(0, 6)}.csv`;
    await unscopedPrisma.exportJob.update({
      where: { id: job.id },
      data: { status: 'READY', fileKey: `${collegeA.id}/exports/${job.id}/${fileName}`, fileName },
    });
    const ready = await officer(collegeA).send('get', `/api/v1/exports/${job.id}/download`);
    expect(ready.status).toBe(200);
    expect((ready.body as { url: string }).url).toContain('signed');
  });
});
