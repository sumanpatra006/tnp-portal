import type { TenantPrisma } from '@tnp/db';
import {
  applicationTransition,
  nextRound,
  outcomeEvents,
  type ApplicationEventName,
  type ApplicationStatus,
  type RoundOutcome,
  type DriveApplicant,
  type DriveApplicantsDto,
  type DriveApplicationsQuery,
  type RoundResultsInput,
  type RoundResultsResponse,
} from '@tnp/shared';
import { AppError } from '../../utils/AppError.js';
import type { TenantTx } from '../../utils/db.js';
import { addOutbox } from '../../utils/outbox.js';
import type { AuditService } from '../audit/index.js';
import type { DrivesService } from '../drives/index.js';
import type { ImportsService, UploadedFile } from '../imports/index.js';
import type { StudentsService } from '../students/students.service.js';
import { createApplicationsRepository } from './applications.repository.js';

type Actor = { id: string; institutionId: string | null };

const changed = () =>
  new AppError('INVALID_TRANSITION', 409, 'An application changed meanwhile. Try again.');

const OUTCOME_TEXT = { QUALIFIED: 'qualified', REJECTED: 'not selected', ABSENT: 'absent' };

/**
 * T&P's side of a drive's rounds: who is in which round, recording outcomes one by one, in bulk
 * or from a CSV, and moving each application on through the transition table.
 */
export function createRoundsService(deps: {
  audit: Pick<AuditService, 'record'>;
  drives: Pick<DrivesService, 'driveRounds' | 'roundContext' | 'act' | 'jobProfileSummaries'>;
  students: Pick<StudentsService, 'summaries'>;
  imports: Pick<ImportsService, 'upload' | 'get' | 'confirm' | 'errorReportUrl'>;
}) {
  const repo = createApplicationsRepository;

  const roundOf = async (db: TenantPrisma, roundId: string) => {
    const ctx = await deps.drives.roundContext(db, roundId);
    if (!ctx) throw new AppError('NOT_FOUND', 404, 'Round not found.');
    return ctx;
  };
  const inProgress = (status: string) => {
    if (status !== 'IN_PROGRESS') {
      throw new AppError(
        'INVALID_TRANSITION',
        409,
        'Start the rounds first: results are recorded while the drive is in progress.',
      );
    }
  };

  /**
   * Records the results and moves the applications on, in batches: applicants with the same
   * status take the same steps, so each step is one guarded update and one history insert.
   */
  const apply = async (
    tx: TenantTx,
    todo: { id: string; status: ApplicationStatus; events: ApplicationEventName[] }[],
    result: { roundId: string; outcome: RoundOutcome; remarks: string | null },
    actorId: string,
    note: string,
  ) => {
    await repo(tx).recordResults(
      todo.map((t) => ({ ...result, applicationId: t.id, recordedById: actorId })),
    );
    const groups = new Map<ApplicationStatus, typeof todo>();
    for (const t of todo) groups.set(t.status, [...(groups.get(t.status) ?? []), t]);
    for (const [status, group] of groups) {
      const ids = group.map((t) => t.id);
      const events = group[0]?.events ?? [];
      // A result that leaves the status as it was still goes in the history.
      const steps = events.length === 0 ? [['ROUND_RESULT', status] as const] : [];
      let from = status;
      for (const event of events) {
        const to = applicationTransition(from, event);
        if (!to) throw changed();
        if ((await repo(tx).transitionMany(ids, from, to, event, actorId, note)) !== ids.length) {
          throw changed();
        }
        from = to;
      }
      for (const [event, same] of steps) {
        await repo(tx).transitionMany(ids, same, same, event, actorId, note);
      }
    }
  };

  return {
    /** Moves the drive from registration closed to rounds in progress. */
    startRounds: (db: TenantPrisma, actor: Actor, driveId: string) =>
      deps.drives.act(db, actor, driveId, 'START'),

    async applicants(
      db: TenantPrisma,
      driveId: string,
      { roundId, status, cursor, limit }: DriveApplicationsQuery,
    ): Promise<DriveApplicantsDto> {
      const drive = await deps.drives.driveRounds(db, driveId);
      if (!drive) throw new AppError('NOT_FOUND', 404, 'Drive not found.');
      const rows = await repo(db).forDrive(driveId);
      const students = await deps.students.summaries(
        db,
        rows.map((r) => r.studentId),
      );
      const roles = await deps.drives.jobProfileSummaries(
        db,
        rows.map((r) => r.jobProfileId),
      );

      const all: DriveApplicant[] = rows.flatMap((r) => {
        const student = students.get(r.studentId);
        if (!student) return [];
        return [
          {
            id: r.id,
            status: r.status,
            appliedAt: r.appliedAt.toISOString(),
            student,
            jobProfile: {
              id: r.jobProfileId,
              title: roles.get(r.jobProfileId)?.jobProfile.title ?? '',
            },
            results: r.results,
            currentRoundId:
              r.status === 'WITHDRAWN' ? null : (nextRound(drive.rounds, r.results)?.id ?? null),
          },
        ];
      });

      const rounds = drive.rounds.map((round) => {
        const results = all.flatMap((a) => a.results.filter((x) => x.roundId === round.id));
        return {
          ...round,
          waiting: all.filter((a) => a.currentRoundId === round.id).length,
          qualified: results.filter((x) => x.outcome === 'QUALIFIED').length,
          out: results.filter((x) => x.outcome !== 'QUALIFIED').length,
        };
      });

      const matching = all.filter(
        (a) =>
          (!status || a.status === status) &&
          (!roundId ||
            a.currentRoundId === roundId ||
            a.results.some((x) => x.roundId === roundId)),
      );
      const start = cursor ? matching.findIndex((a) => a.id === cursor) + 1 : 0;
      const page = matching.slice(start, start + limit);
      return {
        data: page,
        nextCursor: start + limit < matching.length ? (page.at(-1)?.id ?? null) : null,
        rounds,
        total: matching.length,
      };
    },

    /** One outcome for many applicants; those not waiting on this round are skipped. */
    async record(
      db: TenantPrisma,
      actor: Actor,
      roundId: string,
      { applicationIds, outcome, remarks }: RoundResultsInput,
    ): Promise<RoundResultsResponse> {
      const ctx = await roundOf(db, roundId);
      inProgress(ctx.driveStatus);
      const rows = await repo(db).forDrive(ctx.driveId, applicationIds);
      const byId = new Map(rows.map((r) => [r.id, r]));
      const skipped: RoundResultsResponse['skipped'] = [];
      const todo: {
        id: string;
        status: ApplicationStatus;
        events: NonNullable<ReturnType<typeof outcomeEvents>>;
      }[] = [];

      for (const id of new Set(applicationIds)) {
        const row = byId.get(id);
        if (!row) {
          skipped.push({ id, reason: 'Not an application to this drive.' });
          continue;
        }
        const events = outcomeEvents(row.status, outcome, {
          first: ctx.first,
          final: ctx.round.isFinal,
        });
        if (events === null || row.status === 'WITHDRAWN') {
          skipped.push({ id, reason: 'The application is no longer in the running.' });
          continue;
        }
        if (row.results.some((r) => r.roundId === roundId)) {
          skipped.push({ id, reason: 'This round already has a result for the applicant.' });
          continue;
        }
        if (nextRound(ctx.rounds, row.results)?.id !== roundId) {
          skipped.push({ id, reason: 'The applicant is not in this round.' });
          continue;
        }
        todo.push({ id, status: row.status, events });
      }

      const note = `${ctx.round.name}: ${OUTCOME_TEXT[outcome]}`;
      await db.$transaction(
        async (tx) => {
          await apply(tx, todo, { roundId, outcome, remarks: remarks ?? null }, actor.id, note);
          await addOutbox(
            tx,
            todo.map((t) => ({
              type: 'ROUND_RESULT' as const,
              payload: { applicationId: t.id, roundId, outcome },
            })),
          );
          if (todo.length > 0) {
            await repo(tx).audit(
              deps.audit.record({
                institutionId: actor.institutionId,
                actorId: actor.id,
                action: 'round.results',
                entityType: 'Round',
                entityId: roundId,
                after: { outcome, remarks: remarks ?? null, applicationIds: todo.map((t) => t.id) },
              }),
            );
          }
        },
        { timeout: 60_000 },
      );
      return { recorded: todo.map((t) => t.id), skipped };
    },

    async uploadResults(db: TenantPrisma, actor: Actor, roundId: string, file?: UploadedFile) {
      const ctx = await roundOf(db, roundId);
      inProgress(ctx.driveStatus);
      return deps.imports.upload(db, actor, file, { type: 'ROUND_RESULTS', roundId });
    },

    resultsImport: (db: TenantPrisma, roundId: string, id: string) =>
      deps.imports.get(db, id, { type: 'ROUND_RESULTS', roundId }),

    confirmResults: (db: TenantPrisma, actor: Actor, roundId: string, id: string) =>
      deps.imports.confirm(db, actor, id, { type: 'ROUND_RESULTS', roundId }),

    resultsErrorReport: (db: TenantPrisma, roundId: string, id: string) =>
      deps.imports.errorReportUrl(db, id, { type: 'ROUND_RESULTS', roundId }),
  };
}

export type RoundsService = ReturnType<typeof createRoundsService>;
