import { randomUUID } from 'node:crypto';
import type { TenantPrisma } from '@tnp/db';
import { ALLOWLIST_COLUMNS, IMPORT_JOB_NAMES } from '@tnp/shared';
import type { ImportQueue } from '../../config/queue.js';
import type { Storage } from '../../config/storage.js';
import { AppError } from '../../utils/AppError.js';
import type { AuditService } from '../audit/index.js';
import { toImportJobDto } from './imports.dto.js';
import { createImportsRepository, type ImportScope } from './imports.repository.js';

export type { ImportScope } from './imports.repository.js';
const STUDENTS: ImportScope = { type: 'STUDENT_ALLOWLIST' };

type Actor = { id: string; institutionId: string | null };
export type UploadedFile = { originalname: string; mimetype: string; buffer: Buffer };

// Spreadsheet apps on Windows label CSV files as Excel; the contents are checked by the worker.
const CSV_TYPES = new Set(['text/csv', 'application/vnd.ms-excel', 'text/plain']);

export const STUDENT_TEMPLATE = [
  ALLOWLIST_COLUMNS.join(','),
  'CSE-2027-001,Sample Student,sample.student@college.edu,CSE,2027',
  '',
].join('\r\n');

const notFound = () => new AppError('NOT_FOUND', 404, 'Import not found.');

export function createImportsService(deps: {
  storage: Storage;
  queue: ImportQueue;
  audit: Pick<AuditService, 'record'>;
}) {
  const find = async (db: TenantPrisma, id: string, scope: ImportScope) => {
    const job = await createImportsRepository(db).findById(id, scope);
    if (!job) throw notFound();
    return job;
  };

  return {
    /** Stores the CSV and queues its validation; the preview is ready when the worker is done. */
    async upload(
      db: TenantPrisma,
      actor: Actor,
      file: UploadedFile | undefined,
      scope: ImportScope = STUDENTS,
    ) {
      if (!file) throw new AppError('FILE_INVALID', 400, 'Choose a CSV file to upload.');
      const isCsv =
        file.originalname.toLowerCase().endsWith('.csv') && CSV_TYPES.has(file.mimetype);
      // A NUL byte never appears in text, so this turns away spreadsheets and other binaries.
      if (!isCsv || file.buffer.includes(0)) {
        throw new AppError(
          'FILE_INVALID',
          400,
          scope.type === 'STUDENT_ALLOWLIST'
            ? 'Upload the student list as a .csv file.'
            : 'Upload the results as a .csv file.',
        );
      }
      if (!actor.institutionId) throw notFound();

      const fileKey = `institutions/${actor.institutionId}/imports/${randomUUID()}.csv`;
      await deps.storage.put(fileKey, file.buffer, 'text/csv');
      const job = await createImportsRepository(db).create(
        { fileKey, createdById: actor.id },
        scope,
      );
      await deps.queue.add(
        IMPORT_JOB_NAMES.validate,
        { importJobId: job.id, institutionId: actor.institutionId },
        `import-validate-${job.id}`,
      );
      return toImportJobDto(job);
    },

    get: async (db: TenantPrisma, id: string, scope: ImportScope = STUDENTS) =>
      toImportJobDto(await find(db, id, scope)),

    /**
     * Queues the import of the valid rows. Confirming again, or while it runs, changes nothing:
     * only the first confirm moves the job on, and the queue job id is fixed per import.
     */
    async confirm(db: TenantPrisma, actor: Actor, id: string, scope: ImportScope = STUDENTS) {
      const job = await find(db, id, scope);
      if (job.status === 'IMPORTING' || job.status === 'DONE') return toImportJobDto(job);
      if (job.status !== 'PREVIEW_READY' || !actor.institutionId) {
        throw new AppError('CONFLICT', 409, 'This import is not ready to confirm.');
      }
      const audit = deps.audit.record({
        institutionId: actor.institutionId,
        actorId: actor.id,
        action: 'import.confirm',
        entityType: 'ImportJob',
        entityId: id,
        after: { validRows: job.validRows },
      });
      if (await createImportsRepository(db).startImport(id, audit)) {
        await deps.queue.add(
          IMPORT_JOB_NAMES.confirm,
          { importJobId: id, institutionId: actor.institutionId },
          `import-confirm-${id}`,
        );
      }
      return toImportJobDto(await find(db, id, scope));
    },

    async errorReportUrl(db: TenantPrisma, id: string, scope: ImportScope = STUDENTS) {
      const job = await find(db, id, scope);
      if (!job.errorReportKey) throw notFound();
      return deps.storage.downloadUrl(job.errorReportKey, `import-errors-${id}.csv`);
    },
  };
}

export type ImportsService = ReturnType<typeof createImportsService>;
