import { forTenant, unscopedPrisma } from '@tnp/db';
import { expectTenantIsolation } from '@tnp/db/testing';
import { describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';
import { createImportsRepository } from './imports.repository.js';

const { app, files, queued } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();

const CSV = Buffer.from(
  'reg_no,name,email,department_code,graduation_year\r\nCSE-1,Sample Student,s1@college.test,CSE,2027\r\n',
);
type ImportBody = { import: { id: string; status: string } };

async function signedIn(
  college: { id: string; slug: string },
  role: 'TNP_STAFF' | 'STUDENT' = 'TNP_STAFF',
) {
  const user = await makeUser(college.id, { role });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  return { browser, user };
}

const uploadCsv = (browser: Browser, body = CSV, name = 'students.csv', type = 'text/csv') =>
  browser.upload('/api/v1/imports', { body, name, type });

describe('student-list imports', () => {
  it('stores the upload and queues its validation', async () => {
    const { browser } = await signedIn(collegeA);
    const res = await uploadCsv(browser);

    expect(res.status).toBe(202);
    const { id, status } = (res.body as ImportBody).import;
    expect(status).toBe('UPLOADED');
    const job = await unscopedPrisma.importJob.findUniqueOrThrow({ where: { id } });
    expect(job.institutionId).toBe(collegeA.id);
    expect(job.fileKey).toMatch(new RegExp(`^institutions/${collegeA.id}/imports/`));
    expect(files.get(job.fileKey)).toEqual(CSV);
    expect(queued.filter((j) => j.payload.importJobId === id)).toEqual([
      {
        name: 'validate',
        payload: { importJobId: id, institutionId: collegeA.id },
        jobId: `import-validate-${id}`,
      },
    ]);
  });

  it('refuses files that are not CSV, too large, or missing', async () => {
    const { browser } = await signedIn(collegeA);
    const xlsx = await uploadCsv(browser, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0]), 'list.xlsx');
    expect(errorCode(xlsx)).toBe('FILE_INVALID');
    const binary = await uploadCsv(browser, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0]));
    expect(errorCode(binary)).toBe('FILE_INVALID');
    const huge = await uploadCsv(browser, Buffer.alloc(5 * 1024 * 1024 + 1, 'a'));
    expect(huge.status).toBe(400);
    expect(errorCode(huge)).toBe('FILE_INVALID');
    const none = await browser.send('post', '/api/v1/imports');
    expect(errorCode(none)).toBe('FILE_INVALID');
  });

  it('is for T&P staff only', async () => {
    const { browser } = await signedIn(collegeA, 'STUDENT');
    expect((await uploadCsv(browser)).status).toBe(403);
    expect((await browser.send('get', '/api/v1/imports/templates/students.csv')).status).toBe(403);
  });

  it('serves the template', async () => {
    const { browser } = await signedIn(collegeA);
    const res = await browser.send('get', '/api/v1/imports/templates/students.csv');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text.split('\r\n')[0]).toBe('reg_no,name,email,department_code,graduation_year');
  });

  it('confirms once: a second confirm changes nothing', async () => {
    const { browser, user } = await signedIn(collegeA);
    const { id } = ((await uploadCsv(browser)).body as ImportBody).import;
    const confirm = () => browser.send('post', `/api/v1/imports/${id}/confirm`);

    const early = await confirm();
    expect(early.status).toBe(409);
    expect(errorCode(early)).toBe('CONFLICT');

    // As the worker leaves it after validation.
    await unscopedPrisma.importJob.update({
      where: { id },
      data: { status: 'PREVIEW_READY', totalRows: 1, validRows: 1, errorRows: 0 },
    });
    const first = await confirm();
    expect(first.status).toBe(202);
    expect((first.body as ImportBody).import.status).toBe('IMPORTING');
    const second = await confirm();
    expect(second.status).toBe(202);

    expect(queued.filter((j) => j.payload.importJobId === id).map((j) => j.name)).toEqual([
      'validate',
      'confirm',
    ]);
    const audits = await unscopedPrisma.auditLog.findMany({
      where: { entityId: id, action: 'import.confirm' },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0]?.actorId).toBe(user.id);
  });

  it('shows the error preview and links the error report', async () => {
    const { browser } = await signedIn(collegeA);
    const { id } = ((await uploadCsv(browser)).body as ImportBody).import;
    const report = () => browser.send('get', `/api/v1/imports/${id}/error-report`);
    expect((await report()).status).toBe(404);

    const errors = [{ line: 2, field: 'email', message: 'Enter an email address.' }];
    await unscopedPrisma.importJob.update({
      where: { id },
      data: {
        status: 'PREVIEW_READY',
        errorRows: 1,
        errorPreview: errors,
        errorReportKey: 'institutions/x/imports/y-errors.csv',
      },
    });
    const res = await browser.send('get', `/api/v1/imports/${id}`);
    expect(res.body).toMatchObject({ import: { errors, hasErrorReport: true, errorRows: 1 } });
    expect((await report()).body).toEqual({
      url: 'https://storage.test/institutions/x/imports/y-errors.csv?signed',
    });
  });

  it('never shows one college another college’s import', async () => {
    const a = await signedIn(collegeA);
    const b = await signedIn(collegeB);
    const { id } = ((await uploadCsv(a.browser)).body as ImportBody).import;

    expect((await b.browser.send('get', `/api/v1/imports/${id}`)).status).toBe(404);
    expect((await b.browser.send('post', `/api/v1/imports/${id}/confirm`)).status).toBe(404);
  });

  it('keeps the repository tenant-scoped', async () => {
    const STUDENTS = { type: 'STUDENT_ALLOWLIST' } as const;
    await expectTenantIsolation((db) => {
      const repo = createImportsRepository(db);
      return {
        create: () => repo.create({ fileKey: 'k.csv', createdById: 'u' }, STUDENTS),
        read: (id) => repo.findById(id, STUDENTS),
      };
    });
    // The tenant client stamps institutionId on create.
    const job = await createImportsRepository(forTenant(collegeA.id)).create(
      { fileKey: 'k.csv', createdById: 'u' },
      STUDENTS,
    );
    expect(job.institutionId).toBe(collegeA.id);
  });
});
