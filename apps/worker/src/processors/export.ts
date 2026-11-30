import { PassThrough } from 'node:stream';
import {
  forTenant,
  type ApplicationStatus,
  type ExportJob,
  type Prisma,
  type TenantPrisma,
} from '@tnp/db';
import {
  EXPORT_COLUMN_LABELS,
  EXPORT_JOB_NAMES,
  exportJobPayloadSchema,
  isPiiColumn,
  paiseToLpa,
  PII_MASK,
  type ExportColumn,
  type ExportType,
} from '@tnp/shared';
import { ZipArchive } from 'archiver';
import type { Job } from 'bullmq';
import ExcelJS from 'exceljs';
import type { Logger } from 'pino';
import { csvLine } from '../csv.js';
import type { Storage } from '../storage.js';

/**
 * Which applicants each export type is about. `applicants` is everyone still in the running;
 * the others narrow to where the applicant has reached. Withdrawn applications are never
 * exported: the student took themselves out.
 */
const STATUSES: Record<Exclude<ExportType, 'students'>, ApplicationStatus[]> = {
  applicants: ['APPLIED', 'SHORTLISTED', 'IN_ROUNDS', 'SELECTED', 'REJECTED'],
  interested: ['APPLIED'],
  shortlisted: ['SHORTLISTED', 'IN_ROUNDS'],
  selected: ['SELECTED'],
};

const studentInclude = {
  user: { select: { name: true, email: true, phone: true } },
  department: { select: { code: true, name: true } },
} satisfies Prisma.StudentProfileInclude;

type StudentRow = Prisma.StudentProfileGetPayload<{ include: typeof studentInclude }>;
type ApplicationRow = Prisma.ApplicationGetPayload<{
  include: {
    student: { include: typeof studentInclude };
    jobProfile: { select: { title: true; ctcPaise: true } };
  };
}>;

/** One exported record: always a student, and the application when the export is about a drive. */
type Record_ = { student: StudentRow; application?: ApplicationRow };

const date = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : '');

/** The cell for one column, before masking. */
function cell(column: ExportColumn, { student, application }: Record_): string {
  switch (column) {
    case 'regNo':
      return student.regNo;
    case 'name':
      return student.user.name;
    case 'email':
      return student.user.email;
    case 'phone':
      return student.user.phone ?? '';
    case 'department':
      return student.department.code;
    case 'graduationYear':
      return String(student.graduationYear);
    case 'cgpa':
      return student.cgpa?.toString() ?? '';
    case 'activeBacklogs':
      return String(student.activeBacklogs);
    case 'totalBacklogs':
      return String(student.totalBacklogs);
    case 'gender':
      return student.gender ?? '';
    case 'placementStatus':
      return student.placementStatus;
    case 'verificationStatus':
      return student.verificationStatus;
    case 'applicationStatus':
      return application?.status ?? '';
    case 'appliedAt':
      return date(application?.appliedAt ?? null);
    case 'jobProfile':
      return application?.jobProfile.title ?? '';
    case 'ctc':
      return application?.jobProfile.ctcPaise == null
        ? ''
        : `${paiseToLpa(Number(application.jobProfile.ctcPaise))} LPA`;
  }
}

/** Personal columns are withheld unless the officer opted in (CLAUDE.md §9, DPDP Act). */
const row = (columns: ExportColumn[], record: Record_, includePii: boolean) =>
  columns.map((column) => (!includePii && isPiiColumn(column) ? PII_MASK : cell(column, record)));

async function records(db: TenantPrisma, job: ExportJob): Promise<Record_[]> {
  const cohort = {
    ...(job.departmentId ? { departmentId: job.departmentId } : {}),
    ...(job.graduationYear === null ? {} : { graduationYear: job.graduationYear }),
  };
  if (job.type === 'STUDENTS') {
    const students = await db.studentProfile.findMany({
      where: cohort,
      include: studentInclude,
      orderBy: { regNo: 'asc' },
    });
    return students.map((student) => ({ student }));
  }
  const type = job.type.toLowerCase() as Exclude<ExportType, 'students'>;
  const applications = await db.application.findMany({
    where: {
      driveId: job.driveId ?? '',
      status: { in: STATUSES[type] },
      ...(Object.keys(cohort).length > 0 ? { student: cohort } : {}),
    },
    include: {
      student: { include: studentInclude },
      jobProfile: { select: { title: true, ctcPaise: true } },
    },
    orderBy: { student: { regNo: 'asc' } },
  });
  return applications.map((application) => ({ student: application.student, application }));
}

const sheet = async (columns: ExportColumn[], rows: string[][]) => {
  const book = new ExcelJS.Workbook();
  const page = book.addWorksheet('Export');
  page.addRow(columns.map((c) => EXPORT_COLUMN_LABELS[c])).font = { bold: true };
  for (const cells of rows) page.addRow(cells);
  page.columns.forEach((column) => {
    column.width = 18;
  });
  return Buffer.from(await book.xlsx.writeBuffer());
};

/**
 * The applicants' resumes as they were when they applied. Entries are appended to the archive as
 * they are read, so only one PDF is held at a time.
 */
async function resumeZip(db: TenantPrisma, job: ExportJob, storage: Storage) {
  const snapshots = await db.resumeSnapshot.findMany({
    where: { application: { driveId: job.driveId ?? '', status: { in: STATUSES.applicants } } },
    include: {
      resumeFile: { select: { storageKey: true } },
      application: {
        include: { student: { select: { regNo: true, user: { select: { name: true } } } } },
      },
    },
  });
  const archive = new ZipArchive({ zlib: { level: 9 } });
  const sink = new PassThrough();
  const chunks: Buffer[] = [];
  sink.on('data', (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<void>((resolve, reject) => {
    sink.on('end', resolve);
    archive.on('error', reject);
  });
  archive.pipe(sink);

  let added = 0;
  for (const snapshot of snapshots) {
    const key = snapshot.resumeFile.storageKey;
    if (!key) continue;
    const pdf = await storage.getIfExists(key);
    if (!pdf) continue;
    const { regNo, user } = snapshot.application.student;
    // A file name a person can scan, with nothing that could escape the archive directory.
    const safe = `${regNo}-${user.name}`.replace(/[^\w.-]+/g, '-').slice(0, 80);
    archive.append(pdf, { name: `${safe}.pdf` });
    added += 1;
  }
  await archive.finalize();
  await finished;
  return { body: Buffer.concat(chunks), count: added };
}

export function createExportProcessor(deps: { storage: Storage; logger: Logger }) {
  async function build(db: TenantPrisma, institutionId: string, id: string) {
    const job = await db.exportJob.findFirst({ where: { id } });
    if (!job || job.status !== 'QUEUED') return;
    await db.exportJob.update({ where: { id }, data: { status: 'BUILDING' } });

    const stamp = new Date().toISOString().slice(0, 10);
    const base = `${job.type.toLowerCase()}-${stamp}`;
    let body: Buffer;
    let count: number;
    let fileName: string;
    let contentType: string;

    if (job.format === 'ZIP') {
      ({ body, count } = await resumeZip(db, job, deps.storage));
      fileName = `${base}-resumes.zip`;
      contentType = 'application/zip';
    } else {
      const columns = job.columns as ExportColumn[];
      const rows = (await records(db, job)).map((record) => row(columns, record, job.includePii));
      count = rows.length;
      if (job.format === 'XLSX') {
        body = await sheet(columns, rows);
        fileName = `${base}.xlsx`;
        contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      } else {
        const head = csvLine(columns.map((c) => EXPORT_COLUMN_LABELS[c]));
        body = Buffer.from([head, ...rows.map(csvLine)].join('\r\n'), 'utf8');
        fileName = `${base}.csv`;
        contentType = 'text/csv';
      }
    }

    const fileKey = `${institutionId}/exports/${job.id}/${fileName}`;
    await deps.storage.put(fileKey, body, contentType);
    await db.exportJob.update({
      where: { id },
      data: { status: 'READY', fileKey, fileName, rowCount: count },
    });
  }

  return async (job: Job): Promise<void> => {
    const { exportJobId, institutionId } = exportJobPayloadSchema.parse(job.data);
    const db = forTenant(institutionId);
    try {
      if (job.name !== EXPORT_JOB_NAMES.build) throw new Error(`Unknown export job: ${job.name}`);
      await build(db, institutionId, exportJobId);
    } catch (err) {
      // After the last retry the export is marked failed, so the history page stops waiting.
      if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
        deps.logger.error({ jobId: job.id, err }, 'export failed');
        await db.exportJob.updateMany({
          where: { id: exportJobId },
          data: { status: 'FAILED', failureReason: 'The file could not be built.' },
        });
      }
      throw err;
    }
  };
}
