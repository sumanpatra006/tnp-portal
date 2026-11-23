import type { ImportJob, Prisma, TenantPrisma } from '@tnp/db';
import {
  applicationTransition,
  IMPORT_ERROR_PREVIEW,
  nextRound,
  outcomeEvents,
  ROUND_RESULT_COLUMNS,
  roundResultRowSchema,
  toOutboxRow,
  type ApplicationEventName,
  type ApplicationStatus,
  type ImportRowError,
  type RoundOutcome,
} from '@tnp/shared';
import { parse } from 'csv-parse/sync';
import type { Storage } from '../storage.js';
import { csvLine } from './import.js';

type Valid = {
  line: number;
  applicationId: string;
  status: ApplicationStatus;
  outcome: RoundOutcome;
  remarks: string | null;
  events: ApplicationEventName[];
};
type Checked = {
  total: number;
  valid: Valid[];
  errors: ImportRowError[];
  invalid: { line: number; cells: Record<string, string>; messages: string[] }[];
  fileProblem: boolean;
};

const OUTCOME_TEXT = { QUALIFIED: 'qualified', REJECTED: 'not selected', ABSENT: 'absent' };
// institutionId is stamped by the tenant client on every create.
const owned = <T>(data: T) => data as T & { institutionId: string };

const fileError = (message: string, total = 0): Checked => ({
  total,
  valid: [],
  invalid: [],
  errors: [{ line: 1, field: 'file', message }],
  fileProblem: true,
});

/**
 * Checks a round's results CSV against the drive's applicants. Every problem is reported,
 * unknown registration numbers included; nothing is written.
 */
async function check(db: TenantPrisma, file: Buffer, roundId: string): Promise<Checked> {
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
    return fileError(
      `The file is not valid CSV: ${err instanceof Error ? err.message : 'it could not be read.'}`,
    );
  }
  const missing = ['reg_no', 'outcome'].filter((c) => !header.includes(c));
  if (missing.length > 0)
    return fileError(`Missing columns: ${missing.join(', ')}.`, records.length);
  if (records.length === 0) return fileError('The file has no result rows.');

  const round = await db.round.findFirst({
    where: { id: roundId },
    select: {
      id: true,
      name: true,
      sequence: true,
      isFinal: true,
      drive: {
        select: {
          id: true,
          rounds: { select: { id: true, sequence: true }, orderBy: { sequence: 'asc' } },
        },
      },
    },
  });
  if (!round) return fileError('The round no longer exists.', records.length);
  const first = round.drive.rounds[0]?.id === round.id;

  const applicants = new Map(
    (
      await db.application.findMany({
        where: { driveId: round.drive.id },
        select: {
          id: true,
          status: true,
          student: { select: { regNo: true } },
          results: { select: { roundId: true, outcome: true } },
        },
      })
    ).map((a) => [a.student.regNo.toUpperCase(), a]),
  );

  const result: Checked = {
    total: records.length,
    valid: [],
    errors: [],
    invalid: [],
    fileProblem: false,
  };
  const seen = new Set<string>();
  for (const { record, info } of records) {
    const line = info.lines;
    const messages: { field: string; message: string }[] = [];
    const parsed = roundResultRowSchema.safeParse(record);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        messages.push({ field: String(issue.path[0] ?? 'row'), message: issue.message });
      }
    } else {
      const row = parsed.data;
      const key = row.reg_no.toUpperCase();
      const app = applicants.get(key);
      if (seen.has(key)) {
        messages.push({
          field: 'reg_no',
          message: 'This registration number is on an earlier row too.',
        });
      } else if (!app) {
        messages.push({
          field: 'reg_no',
          message: 'No applicant to this drive has this registration number.',
        });
      } else {
        const events = outcomeEvents(app.status, row.outcome, { first, final: round.isFinal });
        if (app.results.some((r) => r.roundId === round.id)) {
          messages.push({ field: 'reg_no', message: 'This round already has a result for them.' });
        } else if (events === null || app.status === 'WITHDRAWN') {
          messages.push({
            field: 'reg_no',
            message: 'Their application is no longer in the running.',
          });
        } else if (nextRound(round.drive.rounds, app.results)?.id !== round.id) {
          messages.push({ field: 'reg_no', message: 'They are not in this round.' });
        } else {
          result.valid.push({
            line,
            applicationId: app.id,
            status: app.status,
            outcome: row.outcome,
            remarks: row.remarks,
            events,
          });
        }
      }
      seen.add(key);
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
      csvLine(['line', ...ROUND_RESULT_COLUMNS, 'errors']),
      ...invalid.map((r) =>
        csvLine([
          String(r.line),
          ...ROUND_RESULT_COLUMNS.map((c) => r.cells[c] ?? ''),
          r.messages.join('; '),
        ]),
      ),
      '',
    ].join('\r\n'),
  );

/** Builds the preview: counts, the first problems and a report of every rejected row. */
export async function validateRoundResults(db: TenantPrisma, job: ImportJob, storage: Storage) {
  await db.importJob.update({ where: { id: job.id }, data: { status: 'VALIDATING' } });
  const checked = await check(db, await storage.get(job.fileKey), job.roundId ?? '');
  let errorReportKey: string | null = null;
  if (checked.invalid.length > 0) {
    errorReportKey = job.fileKey.replace(/\.csv$/, '-errors.csv');
    await storage.put(errorReportKey, errorReport(checked.invalid), 'text/csv');
  }
  await db.importJob.update({
    where: { id: job.id },
    data: {
      status: checked.fileProblem ? 'FAILED' : 'PREVIEW_READY',
      totalRows: checked.total,
      validRows: checked.valid.length,
      errorRows: checked.invalid.length,
      errorReportKey,
      errorPreview: checked.errors.slice(0, IMPORT_ERROR_PREVIEW),
    },
  });
}

/**
 * Records the valid rows and moves each application on, in one transaction. The file is
 * checked again first, so results recorded since the preview are not recorded twice.
 */
export async function confirmRoundResults(db: TenantPrisma, job: ImportJob, storage: Storage) {
  const roundId = job.roundId ?? '';
  const { valid } = await check(db, await storage.get(job.fileKey), roundId);
  const round = await db.round.findFirst({ where: { id: roundId }, select: { name: true } });
  await db.$transaction(
    async (tx) => {
      for (const v of valid) {
        await tx.roundResult.create({
          data: owned({
            roundId,
            applicationId: v.applicationId,
            outcome: v.outcome,
            remarks: v.remarks,
            recordedById: job.createdById,
          }),
        });
        const note = `${round?.name ?? 'Round'}: ${OUTCOME_TEXT[v.outcome]}`;
        const steps: [ApplicationStatus, ApplicationStatus, string][] = [];
        let from = v.status;
        for (const event of v.events) {
          const to = applicationTransition(from, event);
          if (!to) throw new Error(`Transition ${from} + ${event} is not allowed`);
          steps.push([from, to, event]);
          from = to;
        }
        if (steps.length === 0) steps.push([v.status, v.status, 'ROUND_RESULT']);
        for (const [fromStatus, toStatus, event] of steps) {
          const { count } = await tx.application.updateMany({
            where: { id: v.applicationId, status: fromStatus },
            data: { status: toStatus },
          });
          if (count === 0) throw new Error(`Application ${v.applicationId} changed meanwhile`);
          await tx.applicationEvent.create({
            data: owned({
              applicationId: v.applicationId,
              event,
              fromStatus,
              toStatus,
              actorId: job.createdById,
              note,
            } satisfies Omit<Prisma.ApplicationEventUncheckedCreateInput, 'institutionId'>),
          });
        }
      }
      await tx.outboxEvent.createMany({
        data: valid.map((v) =>
          owned(
            toOutboxRow({
              type: 'ROUND_RESULT',
              payload: { applicationId: v.applicationId, roundId, outcome: v.outcome },
            }),
          ),
        ),
        skipDuplicates: true,
      });
      await tx.importJob.update({
        where: { id: job.id },
        data: { status: 'DONE', validRows: valid.length },
      });
    },
    { timeout: 120_000 },
  );
}
