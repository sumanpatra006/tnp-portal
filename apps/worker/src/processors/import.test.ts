import { forTenant, unscopedPrisma } from '@tnp/db';
import { createTestTenant, dropTenants } from '@tnp/db/testing';
import type { Job } from 'bullmq';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createImportProcessor } from './import.js';

const files = new Map<string, Buffer>();
const process = createImportProcessor({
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
  now: () => new Date('2026-11-21T00:00:00Z'),
});

let collegeA = '';
let collegeB = '';
beforeAll(async () => {
  [collegeA, collegeB] = await Promise.all([createTestTenant(), createTestTenant()]);
  for (const id of [collegeA, collegeB]) {
    await forTenant(id).department.createMany({
      data: [
        { code: 'CSE', name: 'Computer Science' },
        { code: 'ECE', name: 'Electronics' },
      ] as never,
    });
  }
}, 30_000);
afterAll(() => dropTenants([collegeA, collegeB]));

const HEADER = 'reg_no,name,email,department_code,graduation_year';

/** 1,000 rows: 990 good, and 10 bad ones that each break a different rule. */
function fixture() {
  const rows = Array.from({ length: 990 }, (_, i) => {
    const n = String(i + 1).padStart(4, '0');
    return `R-${n},Student ${n},student${n}@college.test,${i % 2 ? 'CSE' : 'ece'},2027`;
  });
  const bad = [
    'R-B01,,b01@college.test,CSE,2027', // no name
    ',No Reg,b02@college.test,CSE,2027', // no reg no
    'R-B03,Bad Email,not-an-email,CSE,2027', // email
    'R-B04,Bad Dept,b04@college.test,MECH,2027', // unknown department
    'R-B05,Bad Year,b05@college.test,CSE,27', // not 4 digits
    'R-B06,Far Year,b06@college.test,CSE,2040', // outside ±6 years
    'R-0001,Dup Reg,b07@college.test,CSE,2027', // reg no of row 1
    'R-B08,Dup Email,student0002@college.test,CSE,2027', // email of row 2
    'R-B09,"Quoted, Name",b09@college.test,,2027', // no department
    '=1+2,Short Row,b10@college.test', // missing cells; a formula in reg_no
  ];
  // Spread through the file, so line numbers are checked too.
  for (const [i, row] of bad.entries()) rows.splice(100 * (i + 1) - 1, 0, row);
  return Buffer.from([HEADER, ...rows].join('\r\n'));
}

async function newImport(institutionId: string, body: Buffer) {
  const fileKey = `institutions/${institutionId}/imports/${Math.random()}.csv`;
  files.set(fileKey, body);
  const job = await unscopedPrisma.importJob.create({
    data: { institutionId, type: 'STUDENT_ALLOWLIST', fileKey, createdById: 'tester' },
  });
  return job.id;
}

const run = (name: string, importJobId: string, institutionId: string) =>
  process({
    id: `${name}-${importJobId}`,
    name,
    data: { importJobId, institutionId },
    attemptsMade: 0,
    opts: { attempts: 3 },
  } as unknown as Job);

const snapshot = (institutionId: string) =>
  forTenant(institutionId).studentAllowlist.findMany({ orderBy: { regNo: 'asc' } });

describe('student-list import processor', () => {
  it('validates a 1,000-row file, reports the 10 bad rows, and imports the rest once', async () => {
    const id = await newImport(collegeA, fixture());
    await run('validate', id, collegeA);

    const job = await unscopedPrisma.importJob.findUniqueOrThrow({ where: { id } });
    expect(job).toMatchObject({
      status: 'PREVIEW_READY',
      totalRows: 1000,
      validRows: 990,
      errorRows: 10,
    });
    const preview = job.errorPreview as { line: number; field: string }[];
    expect(preview.map((e) => e.field)).toEqual([
      'name',
      'reg_no',
      'email',
      'department_code',
      'graduation_year',
      'graduation_year',
      'reg_no',
      'email',
      'department_code',
      'department_code',
      'graduation_year',
    ]);
    // The first bad row is the 100th data row, on line 101 after the header.
    expect(preview[0]?.line).toBe(101);
    const report = files.get(job.errorReportKey ?? '')?.toString() ?? '';
    expect(report.split('\r\n')[0]).toBe(`line,${HEADER},errors`);
    expect(report).toContain('"Quoted, Name"');
    // Spreadsheet formulas come back as text.
    expect(report).toContain(",'=1+2,Short Row,");
    expect(report.trim().split('\r\n')).toHaveLength(11);
    // Validation writes nothing to the list.
    expect(await snapshot(collegeA)).toHaveLength(0);

    await unscopedPrisma.importJob.update({ where: { id }, data: { status: 'IMPORTING' } });
    await run('confirm', id, collegeA);
    const imported = await snapshot(collegeA);
    expect(imported).toHaveLength(990);
    expect(imported[0]).toMatchObject({ regNo: 'R-0001', email: 'student0001@college.test' });
    expect((await unscopedPrisma.importJob.findUniqueOrThrow({ where: { id } })).status).toBe(
      'DONE',
    );

    // A repeated job, or the same file confirmed again, changes nothing.
    await run('confirm', id, collegeA);
    await unscopedPrisma.importJob.update({ where: { id }, data: { status: 'IMPORTING' } });
    await run('confirm', id, collegeA);
    expect(await snapshot(collegeA)).toEqual(imported);
    expect(await snapshot(collegeB)).toHaveLength(0);
    // A thousand rows against a real database: slower than the default limit on a busy CI box.
  }, 30_000);

  it('updates existing students by registration number', async () => {
    const id = await newImport(
      collegeB,
      Buffer.from(`${HEADER}\nX-1,Old Name,x1@college.test,CSE,2027\n`),
    );
    await run('validate', id, collegeB);
    await unscopedPrisma.importJob.update({ where: { id }, data: { status: 'IMPORTING' } });
    await run('confirm', id, collegeB);

    const again = await newImport(
      collegeB,
      Buffer.from(`${HEADER}\nX-1,New Name,x1@college.test,ECE,2028\n`),
    );
    await run('validate', again, collegeB);
    await unscopedPrisma.importJob.update({ where: { id: again }, data: { status: 'IMPORTING' } });
    await run('confirm', again, collegeB);

    const rows = await forTenant(collegeB).studentAllowlist.findMany({ where: { regNo: 'X-1' } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'New Name', graduationYear: 2028 });
  });

  it('fails a file without the template columns', async () => {
    const id = await newImport(collegeA, Buffer.from('roll,student\n1,A\n'));
    await run('validate', id, collegeA);
    const job = await unscopedPrisma.importJob.findUniqueOrThrow({ where: { id } });
    expect(job.status).toBe('FAILED');
    const [error] = job.errorPreview as { field: string; message: string }[];
    expect(error?.field).toBe('file');
    expect(error?.message).toContain('reg_no');
  });

  it('does nothing for an import of another college', async () => {
    const id = await newImport(collegeA, fixture());
    await run('validate', id, collegeB);
    expect((await unscopedPrisma.importJob.findUniqueOrThrow({ where: { id } })).status).toBe(
      'UPLOADED',
    );
  });
});
