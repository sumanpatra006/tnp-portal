import type { TenantPrisma } from '@tnp/db';
import {
  DRIVE_JOB_NAMES,
  eligibilityRuleSchema,
  ELIGIBILITY_REASON_CODES,
  driveCtcPaise,
  driveTransition,
  evaluateEligibility,
  publishProblems,
  SCHEDULE_EDITABLE,
  type CalendarItem,
  type CalendarQuery,
  type CreateDriveInput,
  type DriveEventName,
  type DriveListItem,
  type DriveQuery,
  type DriveStatus,
  type EligibilityReasonCode,
  type EligibleCount,
  type OutboxEventInput,
  type Paginated,
  type StudentDriveDto,
  type StudentDriveListItem,
  type StudentDriveQuery,
  type UpdateDriveInput,
} from '@tnp/shared';
import type { DriveQueue } from '../../config/queue.js';
import { AppError } from '../../utils/AppError.js';
import type { AuditService } from '../audit/index.js';
import type { CompaniesService } from '../companies/index.js';
import type { SettingsService } from '../institutions/settings.service.js';
import type { StudentsService } from '../students/students.service.js';
import { toDrive, toDriveListItem, toStudentDrive } from './drives.dto.js';
import type { TenantTx } from '../../utils/db.js';
import {
  createDrivesRepository,
  isOpenForApplications,
  type DriveFields,
  type DriveRow,
} from './drives.repository.js';

type Actor = { id: string; institutionId: string | null };

const notFound = () => new AppError('NOT_FOUND', 404, 'Drive not found.');
const moved = () =>
  new AppError('INVALID_TRANSITION', 409, 'This drive changed meanwhile. Reload and try again.');
const invalid = (path: string, message: string) =>
  new AppError('VALIDATION_FAILED', 400, message, [{ path, message }]);

/** Fields each status still lets T&P change; a draft can change everything. */
const EDITABLE: Partial<Record<DriveStatus, ReadonlySet<string>>> = {
  PUBLISHED: new Set(['registrationOpensAt', 'registrationClosesAt']),
  REGISTRATION_OPEN: new Set(['registrationClosesAt']),
};

const toDate = (v: string | null | undefined) =>
  v === undefined ? undefined : v === null ? null : new Date(v);

/** The stored columns for a drive's own fields (job profiles and rounds are separate). */
function fields(input: UpdateDriveInput): DriveFields {
  const {
    jobProfiles: _p,
    rounds: _r,
    registrationOpensAt,
    registrationClosesAt,
    eligibility,
    ...rest
  } = input;
  return {
    ...rest,
    ...(eligibility ? { eligibility } : {}),
    registrationOpensAt: toDate(registrationOpensAt),
    registrationClosesAt: toDate(registrationClosesAt),
  };
}

/** Drives: drafts, lifecycle transitions, scheduled registration and the eligible count. */
export function createDrivesService(deps: {
  audit: Pick<AuditService, 'record'>;
  driveQueue: DriveQueue;
  companies: Pick<CompaniesService, 'get'>;
  settings: Pick<SettingsService, 'policy'>;
  students: Pick<StudentsService, 'eligibilityPool' | 'eligibilityOf'>;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());
  const repo = createDrivesRepository;
  const record =
    (actor: Actor, action: string, entityId: string) => (before: unknown, after?: unknown) =>
      deps.audit.record({
        institutionId: actor.institutionId,
        actorId: actor.id,
        action,
        entityType: 'Drive',
        entityId,
        before,
        after,
      });

  /** Every verified student with the drive's eligibility result for them. */
  const evaluatePool = async (db: TenantPrisma, drive: ReturnType<typeof toDrive>) => {
    const [policy, pool] = await Promise.all([
      deps.settings.policy(db),
      deps.students.eligibilityPool(db),
    ]);
    const ctc = driveCtcPaise(drive.jobProfiles);
    return pool.map((student) => ({
      student,
      result: evaluateEligibility(student.profile, drive.eligibility, policy, {
        placementStatus: student.placementStatus,
        ...student.placement,
        driveCtcPaise: ctc,
      }),
    }));
  };

  const load = async (db: TenantPrisma, id: string) => {
    const row = await repo(db).find(id);
    if (!row) throw notFound();
    return row;
  };

  const checkCompany = async (db: TenantPrisma, companyId: string) => {
    try {
      await deps.companies.get(db, companyId);
    } catch (err) {
      if (err instanceof AppError && err.code === 'NOT_FOUND') {
        throw invalid('companyId', 'Choose a company from your directory.');
      }
      throw err;
    }
  };

  /**
   * Queues registration to open and close on time. Job ids carry the time, so a changed date
   * adds a new job and the old one finds the drive no longer matches and does nothing.
   */
  const schedule = async (row: DriveRow) => {
    const payload = (at: Date) => ({
      institutionId: row.institutionId,
      driveId: row.id,
      at: at.getTime(),
    });
    const delay = (at: Date) => at.getTime() - now().getTime();
    if (row.status === 'PUBLISHED' && row.registrationOpensAt) {
      const p = payload(row.registrationOpensAt);
      await deps.driveQueue.add(
        DRIVE_JOB_NAMES.open,
        p,
        `drive-open-${row.id}-${p.at}`,
        delay(row.registrationOpensAt),
      );
    }
    if (SCHEDULE_EDITABLE.has(row.status) && row.registrationClosesAt) {
      const p = payload(row.registrationClosesAt);
      await deps.driveQueue.add(
        DRIVE_JOB_NAMES.close,
        p,
        `drive-close-${row.id}-${p.at}`,
        delay(row.registrationClosesAt),
      );
    }
  };

  /** Every live drive (or one), as the signed-in student sees it. */
  const forStudent = async (db: TenantPrisma, userId: string, id?: string) => {
    const [student, policy, rows] = await Promise.all([
      deps.students.eligibilityOf(db, userId),
      deps.settings.policy(db),
      repo(db).live(id),
    ]);
    if (!student) throw new AppError('NOT_FOUND', 404, 'Student profile not found.');
    return rows.map((row) => {
      const result = evaluateEligibility(
        student.profile,
        eligibilityRuleSchema.parse(row.eligibility),
        policy,
        {
          placementStatus: student.placementStatus,
          ...student.placement,
          driveCtcPaise: driveCtcPaise(
            row.jobProfiles.map((p) => ({
              ctcPaise: p.ctcPaise === null ? null : Number(p.ctcPaise),
            })),
          ),
        },
      );
      return toStudentDrive(row, result, student);
    });
  };

  return {
    /** The role a student applies to, with what the apply checks need; null if there is none. */
    async applyTarget(db: TenantPrisma, jobProfileId: string) {
      const row = await repo(db).jobProfileWithDrive(jobProfileId);
      if (!row) return null;
      return {
        jobProfileId: row.id,
        driveId: row.drive.id,
        status: row.drive.status,
        registrationClosesAt: row.drive.registrationClosesAt,
        rules: eligibilityRuleSchema.parse(row.drive.eligibility),
        driveCtcPaise: driveCtcPaise(
          row.drive.jobProfiles.map((p) => ({
            ctcPaise: p.ctcPaise === null ? null : Number(p.ctcPaise),
          })),
        ),
      };
    },

    /** A drive's status and rounds in order; null when there is no such drive here. */
    driveRounds: (db: TenantPrisma, driveId: string) => repo(db).driveWithRounds(driveId),

    /** Each drive's rounds in order, by drive id. */
    async roundsOf(db: TenantPrisma, driveIds: string[]) {
      const byDrive = new Map<
        string,
        { id: string; sequence: number; name: string; isFinal: boolean }[]
      >();
      for (const { driveId, ...round } of await repo(db).roundsOf([...new Set(driveIds)])) {
        byDrive.set(driveId, [...(byDrive.get(driveId) ?? []), round]);
      }
      return byDrive;
    },

    /** The round, its drive's status and all of that drive's rounds; null if there is none. */
    async roundContext(db: TenantPrisma, roundId: string) {
      const found = await repo(db).roundDrive(roundId);
      const drive = found && (await repo(db).driveWithRounds(found.driveId));
      const round = drive?.rounds.find((r) => r.id === roundId);
      if (!drive || !round) return null;
      return {
        round,
        first: round.sequence === drive.rounds[0]?.sequence,
        driveId: drive.id,
        driveStatus: drive.status,
        rounds: drive.rounds,
      };
    },

    /** Checked inside the caller's transaction, so registration cannot close in between. */
    isOpenForApplications: (tx: TenantTx, driveId: string) =>
      isOpenForApplications(tx, driveId, now()),

    /** Role, drive and company for each role id, for application lists. */
    async jobProfileSummaries(db: TenantPrisma, ids: string[]) {
      const rows = await repo(db).jobProfileSummaries([...new Set(ids)]);
      return new Map(
        rows.map((r) => [
          r.id,
          {
            jobProfile: {
              id: r.id,
              title: r.title,
              ctcPaise: r.ctcPaise === null ? null : Number(r.ctcPaise),
              stipendPaise: r.stipendPaise === null ? null : Number(r.stipendPaise),
            },
            drive: {
              id: r.drive.id,
              title: r.drive.title,
              status: r.drive.status,
              company: r.drive.company,
              registrationClosesAt: r.drive.registrationClosesAt?.toISOString() ?? null,
            },
          },
        ]),
      );
    },

    /** Open drives first, closing soonest; then announced ones, opening soonest. */
    async studentList(
      db: TenantPrisma,
      actor: Actor,
      { type, eligible, cursor, limit }: StudentDriveQuery,
    ): Promise<Paginated<StudentDriveListItem>> {
      const time = (iso: string | null) => (iso ? Date.parse(iso) : Number.MAX_SAFE_INTEGER);
      const all = (await forStudent(db, actor.id))
        .filter(
          (d) => (!type || d.type === type) && (eligible === undefined || d.eligible === eligible),
        )
        .sort((a, b) =>
          a.status !== b.status
            ? a.status === 'REGISTRATION_OPEN'
              ? -1
              : 1
            : a.status === 'REGISTRATION_OPEN'
              ? time(a.registrationClosesAt) - time(b.registrationClosesAt)
              : time(a.registrationOpensAt) - time(b.registrationOpensAt),
        );
      const start = cursor ? all.findIndex((d) => d.id === cursor) + 1 : 0;
      const page = all.slice(start, start + limit);
      return {
        data: page.map(
          ({
            description: _d,
            eligibility: _e,
            jobProfiles: _j,
            rounds: _r,
            profileVerified: _v,
            canApply: _c,
            ...item
          }) => item,
        ),
        nextCursor: start + limit < all.length ? (page.at(-1)?.id ?? null) : null,
      };
    },

    async studentGet(db: TenantPrisma, actor: Actor, id: string): Promise<StudentDriveDto> {
      const [drive] = await forStudent(db, actor.id, id);
      if (!drive) throw notFound();
      return drive;
    },

    async list(db: TenantPrisma, query: DriveQuery): Promise<Paginated<DriveListItem>> {
      const rows = await repo(db).list(query);
      const page = rows.slice(0, query.limit);
      return {
        data: page.map(toDriveListItem),
        nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      };
    },

    get: async (db: TenantPrisma, id: string) => toDrive(await load(db, id)),

    /** Registration dates and rounds between two instants, in time order. */
    async calendar(db: TenantPrisma, { from, to }: CalendarQuery): Promise<CalendarItem[]> {
      const start = new Date(from);
      const end = new Date(to);
      const within = (d: Date | null): d is Date => d !== null && d >= start && d < end;
      const { drives, rounds } = await repo(db).calendar(start, end);
      const items: CalendarItem[] = [];
      for (const d of drives) {
        const base = {
          driveId: d.id,
          title: d.title,
          companyName: d.company.name,
          status: d.status,
        };
        if (within(d.registrationOpensAt)) {
          items.push({
            ...base,
            kind: 'REGISTRATION_OPENS',
            at: d.registrationOpensAt.toISOString(),
            roundName: null,
          });
        }
        if (within(d.registrationClosesAt)) {
          items.push({
            ...base,
            kind: 'REGISTRATION_CLOSES',
            at: d.registrationClosesAt.toISOString(),
            roundName: null,
          });
        }
      }
      for (const r of rounds) {
        if (!r.scheduledAt) continue;
        items.push({
          driveId: r.drive.id,
          title: r.drive.title,
          companyName: r.drive.company.name,
          status: r.drive.status,
          kind: 'ROUND',
          at: r.scheduledAt.toISOString(),
          roundName: r.name,
        });
      }
      return items.sort((a, b) => a.at.localeCompare(b.at));
    },

    async create(db: TenantPrisma, actor: Actor, input: CreateDriveInput) {
      await checkCompany(db, input.companyId);
      const row = await repo(db).create(
        { ...fields(input), companyId: input.companyId, title: input.title, createdById: actor.id },
        { jobProfiles: input.jobProfiles, rounds: input.rounds },
        (id) => record(actor, 'drive.create', id)(undefined, input),
      );
      return toDrive(row);
    },

    async update(db: TenantPrisma, actor: Actor, id: string, input: UpdateDriveInput) {
      const current = await load(db, id);
      if (current.status !== 'DRAFT') {
        const allowed = EDITABLE[current.status];
        const blocked = Object.keys(input).filter((k) => !allowed?.has(k));
        if (blocked.length > 0) {
          throw new AppError(
            'DRIVE_NOT_EDITABLE',
            409,
            allowed
              ? 'Once a drive is published, only its registration dates can change.'
              : 'This drive can no longer be changed.',
            { fields: blocked },
          );
        }
        // Dates sent alone are checked against the ones kept.
        const opens = toDate(input.registrationOpensAt) ?? current.registrationOpensAt;
        const closes = toDate(input.registrationClosesAt) ?? current.registrationClosesAt;
        if (!opens || !closes)
          throw invalid('registrationClosesAt', 'A published drive needs both dates.');
        if (closes <= opens)
          throw invalid('registrationClosesAt', 'Registration has to close after it opens.');
        if (closes <= now())
          throw invalid('registrationClosesAt', 'Choose a closing time in the future.');
      }
      if (input.companyId) await checkCompany(db, input.companyId);

      const row = await repo(db).update(
        id,
        current.status,
        fields(input),
        { jobProfiles: input.jobProfiles, rounds: input.rounds },
        (before) => record(actor, 'drive.update', id)(toDrive(before), input),
      );
      if (!row) throw moved();
      if (input.registrationOpensAt !== undefined || input.registrationClosesAt !== undefined) {
        await schedule(row);
      }
      return toDrive(row);
    },

    async remove(db: TenantPrisma, actor: Actor, id: string) {
      const current = await load(db, id);
      if (current.status !== 'DRAFT') {
        throw new AppError(
          'DRIVE_NOT_EDITABLE',
          409,
          'Only drafts can be deleted. Cancel the drive instead.',
        );
      }
      const removed = await repo(db).removeDraft(id, (before) =>
        record(actor, 'drive.delete', id)(before),
      );
      if (!removed) throw moved();
    },

    /** A lifecycle action by T&P. */
    async act(db: TenantPrisma, actor: Actor, id: string, event: DriveEventName) {
      const current = await load(db, id);
      const to = driveTransition(current.status, event);
      if (!to) {
        throw new AppError(
          'INVALID_TRANSITION',
          409,
          'This drive cannot do that in its current state.',
          {
            status: current.status,
            event,
          },
        );
      }
      if (event === 'PUBLISH') {
        const problems = publishProblems(
          {
            type: current.type,
            description: current.description,
            jobProfiles: current.jobProfiles.map((p) => ({
              ctcPaise: p.ctcPaise === null ? null : Number(p.ctcPaise),
            })),
            registrationOpensAt: current.registrationOpensAt?.toISOString() ?? null,
            registrationClosesAt: current.registrationClosesAt?.toISOString() ?? null,
          },
          now(),
        );
        if (problems.length > 0) {
          throw new AppError('DRIVE_INCOMPLETE', 409, 'The drive is not ready to publish.', {
            problems,
          });
        }
      }
      // Each eligible student is told in the same transaction that publishes the drive.
      const told: OutboxEventInput[] =
        event === 'PUBLISH'
          ? (await evaluatePool(db, toDrive(current)))
              .filter(({ result }) => result.eligible)
              .map(({ student }) => ({
                type: 'DRIVE_PUBLISHED' as const,
                payload: { driveId: id, userId: student.userId },
                dedupeKey: `drive-published:${id}:${student.userId}`,
              }))
          : [];
      const row = await repo(db).transition(
        id,
        current.status,
        to,
        event,
        actor.id,
        (before) => record(actor, `drive.${event.toLowerCase()}`, id)(before, { status: to }),
        told,
      );
      if (!row) throw moved();
      if (event === 'PUBLISH') await schedule(row);
      return toDrive(row);
    },

    /** How many verified students pass the drive's rules, and the most common reasons not. */
    async eligibleCount(db: TenantPrisma, id: string): Promise<EligibleCount> {
      const drive = toDrive(await load(db, id));
      const pool = await evaluatePool(db, drive);
      const counts = new Map<EligibilityReasonCode, number>();
      let eligible = 0;
      for (const { result } of pool) {
        if (result.eligible) eligible += 1;
        for (const r of result.reasons) counts.set(r.code, (counts.get(r.code) ?? 0) + 1);
      }
      return {
        eligible,
        total: pool.length,
        reasons: [...counts]
          .map(([code, count]) => ({ code, count }))
          // Ties in rule order, so the list does not depend on row order.
          .sort(
            (a, b) =>
              b.count - a.count ||
              ELIGIBILITY_REASON_CODES.indexOf(a.code) - ELIGIBILITY_REASON_CODES.indexOf(b.code),
          ),
      };
    },
  };
}

export type DrivesService = ReturnType<typeof createDrivesService>;
