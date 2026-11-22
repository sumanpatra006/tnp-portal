import { forTenant, type TenantPrisma } from '@tnp/db';
import {
  ALLOWLIST_COLUMNS,
  allowlistRowSchema,
  IMPORT_ERROR_PREVIEW,
  IMPORT_JOB_NAMES,
  importJobPayloadSchema,
  type AllowlistRow,
  type ImportRowError,
} from '@tnp/shared';
import type { Job } from 'bullmq';
import { parse } from 'csv-parse/sync';
import type { Logger } from 'pino';
import type { Storage } from '../storage.js';
import { confirmRoundResults, validateRoundResults } from './round-results.js';

type Checked = {
  total: number;
  valid: (AllowlistRow & { line: number; departmentId: string })[];
  errors: ImportRowError[];
  /** Invalid rows as they were uploaded, with their messages, for the error report. */
  invalid: { line: number; cells: Record<string, string>; messages: string[] }[];
};

const csvCell = (raw: string) => {
  // Uploaded text goes back to a spreadsheet: a leading = + - @ would run as a formula.
  const value = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
};
export const csvLine = (cells: string[]) => cells.map(csvCell).join(',');

/** Reads the uploaded list and checks every row; nothing is written. */
async function checkFile(db: TenantPrisma, file: Buffer, now: Date): Promise<Checked> {
  let records: { record: Record<string, string>; info: { lines: number } }[];
  let header: string[] = [];
  try {
    records = parse(file, {
      bom: true,
      columns: (names: string[]) => (header = names.map((h) => h.trim().toLowerCase())),
      skip_empty_lines: true,
      relax_column_count: true,
      info: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'The file could not be read as CSV.';
    return {
      total: 0,
      valid: [],
      invalid: [],
      errors: [{ line: 1, field: 'file', message: `The file is not valid CSV: ${message}` }],
    };
  }

  const missing = ALLOWLIST_COLUMNS.filter((c) => !header.includes(c));
  if (records.length === 0 || missing.length > 0) {
    const message =
      missing.length > 0
        ? `Missing columns: ${missing.join(', ')}. Start from the template.`
        : 'The file has no student rows.';
    return {
      total: records.length,
      valid: [],
      invalid: [],
      errors: [{ line: 1, field: 'file', message }],
    };
  }

  const departments = new Map(
    (
      await db.department.findMany({ where: { isActive: true }, select: { id: true, code: true } })
    ).map((d) => [d.code.toUpperCase(), d.id]),
  );
  // Another student already on the list with this email would make the upsert collide.
  const existing = new Map(
    (await db.studentAllowlist.findMany({ select: { regNo: true, email: true } })).map((r) => [
      r.email.toLowerCase(),
      r.regNo,
    ]),
  );

  const schema = allowlistRowSchema(now.getUTCFullYear());
  const seenRegNos = new Set<string>();
  const seenEmails = new Set<string>();
  const result: Checked = { total: records.length, valid: [], errors: [], invalid: [] };

  for (const { record, info } of records) {
    const line = info.lines;
    const messages: { field: string; message: string }[] = [];
    const parsed = schema.safeParse(record);
    if (parsed.success) {
      const row = parsed.data;
      const departmentId = departments.get(row.department_code);
      if (!departmentId) {
        messages.push({
          field: 'department_code',
          message: `No department with code ${row.department_code}.`,
        });
      }
      if (seenRegNos.has(row.reg_no)) {
        messages.push({
          field: 'reg_no',
          message: 'This registration number is on an earlier row too.',
        });
      }
      if (seenEmails.has(row.email)) {
        messages.push({ field: 'email', message: 'This email is on an earlier row too.' });
      }
      const owner = existing.get(row.email);
      if (owner && owner !== row.reg_no) {
        messages.push({
          field: 'email',
          message: 'Another student on the list already has this email.',
        });
      }
      seenRegNos.add(row.reg_no);
      seenEmails.add(row.email);
      if (messages.length === 0 && departmentId) result.valid.push({ ...row, line, departmentId });
    } else {
      for (const issue of parsed.error.issues) {
        messages.push({ field: String(issue.path[0] ?? 'row'), message: issue.message });
      }
    }
    if (messages.length > 0) {
      result.invalid.push({
        line,
        cells: record,
        messages: messages.map((m) => `${m.field}: ${m.message}`),
      });
      for (const m of messages) result.errors.push({ line, ...m });
    }
  }
  return result;
}

const errorReport = (invalid: Checked['invalid']) =>
  Buffer.from(
    [
      csvLine(['line', ...ALLOWLIST_COLUMNS, 'errors']),
      ...invalid.map((r) =>
        csvLine([
          String(r.line),
          ...ALLOWLIST_COLUMNS.map((c) => r.cells[c] ?? ''),
          r.messages.join('; '),
        ]),
      ),
      '',
    ].join('\r\n'),
  );

/**
 * Student-list imports. Both steps are safe to run twice: each starts by checking the import's
 * status, and the import itself is an upsert by registration number.
 */
export function createImportProcessor(deps: {
  storage: Storage;
  logger: Logger;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());

  async function validate(db: TenantPrisma, id: string) {
    const job = await db.importJob.findFirst({ where: { id } });
    if (!job || (job.status !== 'UPLOADED' && job.status !== 'VALIDATING')) return;
    if (job.type === 'ROUND_RESULTS') return validateRoundResults(db, job, deps.storage);
    await db.importJob.update({ where: { id }, data: { status: 'VALIDATING' } });

    const checked = await checkFile(db, await deps.storage.get(job.fileKey), now());
    let errorReportKey: string | null = null;
    if (checked.invalid.length > 0) {
      errorReportKey = job.fileKey.replace(/\.csv$/, '-errors.csv');
      await deps.storage.put(errorReportKey, errorReport(checked.invalid), 'text/csv');
    }
    // A file-level problem (not CSV, missing columns, empty) leaves nothing to import.
    const fileProblem = checked.errors.some((e) => e.field === 'file');
    await db.importJob.update({
      where: { id },
      data: {
        status: fileProblem ? 'FAILED' : 'PREVIEW_READY',
        totalRows: checked.total,
        validRows: checked.valid.length,
        errorRows: checked.invalid.length,
        errorReportKey,
        errorPreview: checked.errors.slice(0, IMPORT_ERROR_PREVIEW),
      },
    });
  }

  async function confirm(db: TenantPrisma, institutionId: string, id: string) {
    const job = await db.importJob.findFirst({ where: { id } });
    if (job?.status !== 'IMPORTING') return;
    if (job.type === 'ROUND_RESULTS') return confirmRoundResults(db, job, deps.storage);

    // Checked again: departments or the list may have changed since the preview.
    const { valid } = await checkFile(db, await deps.storage.get(job.fileKey), now());
    const toData = (row: Checked['valid'][number]) => ({
      regNo: row.reg_no,
      name: row.name,
      email: row.email,
      departmentId: row.departmentId,
      graduationYear: row.graduation_year,
    });
    await db.$transaction(
      async (tx) => {
        // An upsert by registration number: one insert for new students, and an update only
        // where a student's details changed, so an unchanged list writes nothing.
        const current = new Map(
          (
            await tx.studentAllowlist.findMany({
              where: { regNo: { in: valid.map((r) => r.reg_no) } },
            })
          ).map((r) => [r.regNo, r]),
        );
        const created = valid.filter((r) => !current.has(r.reg_no)).map(toData);
        await tx.studentAllowlist.createMany({
          data: created.map((d) => ({ ...d, institutionId })),
          skipDuplicates: true,
        });
        for (const row of valid) {
          const was = current.get(row.reg_no);
          const next = toData(row);
          if (
            was &&
            (was.name !== next.name ||
              was.email !== next.email ||
              was.departmentId !== next.departmentId ||
              was.graduationYear !== next.graduationYear)
          ) {
            await tx.studentAllowlist.update({ where: { id: was.id }, data: next });
          }
        }
        await tx.importJob.update({
          where: { id },
          data: { status: 'DONE', validRows: valid.length },
        });
      },
      { timeout: 120_000 },
    );
  }

  return async (job: Job): Promise<void> => {
    const { importJobId, institutionId } = importJobPayloadSchema.parse(job.data);
    const db = forTenant(institutionId);
    try {
      if (job.name === IMPORT_JOB_NAMES.validate) await validate(db, importJobId);
      else if (job.name === IMPORT_JOB_NAMES.confirm) await confirm(db, institutionId, importJobId);
      else throw new Error(`Unknown import job: ${job.name}`);
    } catch (err) {
      // After the last retry the import is marked failed, so the page stops waiting.
      if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
        deps.logger.error({ jobId: job.id, err }, 'import failed');
        await db.importJob.updateMany({ where: { id: importJobId }, data: { status: 'FAILED' } });
      }
      throw err;
    }
  };
}
