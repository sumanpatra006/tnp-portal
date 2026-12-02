import { Prisma, type TenantPrisma } from '@tnp/db';
import {
  applicationTransition,
  evaluateEligibility,
  type ApplicationStatus,
  type ApplyInput,
  type MyApplicationDto,
  type MyApplicationsQuery,
  type Paginated,
} from '@tnp/shared';
import { AppError } from '../../utils/AppError.js';
import type { TenantTx } from '../../utils/db.js';
import { addOutbox } from '../../utils/outbox.js';
import type { DrivesService } from '../drives/index.js';
import type { SettingsService } from '../institutions/settings.service.js';
import type { ResumeService } from '../resume/resume.service.js';
import type { StudentsService } from '../students/students.service.js';
import { toMyApplication } from './applications.dto.js';
import {
  createApplicationsRepository,
  type ApplicationWithEvents,
} from './applications.repository.js';

type Actor = Parameters<StudentsService['get']>[1];

const notFound = () => new AppError('NOT_FOUND', 404, 'Application not found.');
const closed = (message: string) => new AppError('DRIVE_CLOSED', 409, message);
const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

/** Students applying to drives, withdrawing, and following their applications. */
export function createApplicationsService(deps: {
  students: Pick<StudentsService, 'eligibilityOf'>;
  drives: Pick<
    DrivesService,
    'applyTarget' | 'isOpenForApplications' | 'jobProfileSummaries' | 'roundsOf'
  >;
  settings: Pick<SettingsService, 'policy'>;
  resume: Pick<ResumeService, 'prepare' | 'render'>;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());
  const repo = createApplicationsRepository;

  const studentOf = async (db: TenantPrisma, actor: Actor) => {
    const student = await deps.students.eligibilityOf(db, actor.id);
    if (!student) throw new AppError('NOT_FOUND', 404, 'Student profile not found.');
    return student;
  };

  const present = async (db: TenantPrisma, rows: ApplicationWithEvents[]) => {
    const [summaries, rounds] = await Promise.all([
      deps.drives.jobProfileSummaries(
        db,
        rows.map((r) => r.jobProfileId),
      ),
      deps.drives.roundsOf(
        db,
        rows.map((r) => r.driveId),
      ),
    ]);
    return rows.flatMap((r) => {
      const summary = summaries.get(r.jobProfileId);
      return summary ? [toMyApplication(r, summary, rounds.get(r.driveId) ?? [], now())] : [];
    });
  };

  const one = async (db: TenantPrisma, row: ApplicationWithEvents | null) => {
    const [mine] = row ? await present(db, [row]) : [];
    if (!mine) throw notFound();
    return mine;
  };

  return {
    /** One application's owner, status and role; null when there is none here. */
    find: (db: TenantPrisma, id: string) => repo(db).find(id),

    idsForStudent: (db: TenantPrisma, studentId: string) => repo(db).idsForStudent(studentId),

    idsForDrive: (db: TenantPrisma, driveId: string) => repo(db).idsForDrive(driveId),

    /** The résumé an applicant froze when they applied, for whoever may read that application. */
    snapshotFile: (db: TenantPrisma, applicationId: string) => repo(db).snapshotKey(applicationId),

    /** The student's other applications still in the running, with each role's CTC. */
    async openForStudent(db: TenantPrisma, studentId: string, exceptId: string) {
      const rows = await repo(db).openForStudent(studentId, exceptId);
      const roles = await deps.drives.jobProfileSummaries(
        db,
        rows.map((r) => r.jobProfileId),
      );
      return rows.map((r) => ({
        ...r,
        ctcPaise: roles.get(r.jobProfileId)?.jobProfile.ctcPaise ?? null,
      }));
    },

    /** The placement policy withdraws these, inside the caller's transaction. */
    async autoWithdraw(
      tx: TenantTx,
      items: { id: string; status: ApplicationStatus }[],
      actorId: string,
      note: string,
    ) {
      for (const item of items) {
        const moved = await repo(tx).transition(
          item.id,
          item.status,
          'WITHDRAWN',
          'AUTO_WITHDRAW',
          actorId,
          { withdrawnAt: now() },
          note,
        );
        if (!moved) {
          throw new AppError('INVALID_TRANSITION', 409, 'An application changed meanwhile.');
        }
      }
      await addOutbox(
        tx,
        items.map((item) => ({
          type: 'APPLICATION_STATUS_CHANGED' as const,
          payload: { applicationId: item.id, status: 'WITHDRAWN' },
        })),
      );
    },

    /**
     * Re-checks everything the drive page showed (verified profile, open registration,
     * eligibility and policy), then creates the application, its first event and a snapshot of
     * the profile and resume, together.
     */
    async apply(db: TenantPrisma, actor: Actor, input: ApplyInput): Promise<MyApplicationDto> {
      const student = await studentOf(db, actor);
      if (!student.emailVerified) {
        throw new AppError('EMAIL_NOT_VERIFIED', 403, 'Verify your email address first.');
      }
      if (!student.verified) {
        throw new AppError(
          'PROFILE_NOT_VERIFIED',
          409,
          'Your profile has to be verified before you can apply.',
        );
      }
      const target = await deps.drives.applyTarget(db, input.jobProfileId);
      // Drafts and cancelled drives are invisible to students; others may simply be closed.
      if (!target || target.status === 'DRAFT' || target.status === 'CANCELLED') {
        throw new AppError('NOT_FOUND', 404, 'Drive not found.');
      }
      const isOpen =
        target.status === 'REGISTRATION_OPEN' &&
        target.registrationClosesAt !== null &&
        target.registrationClosesAt > now();
      if (!isOpen) throw closed('Registration for this drive is not open.');

      const policy = await deps.settings.policy(db);
      const result = evaluateEligibility(student.profile, target.rules, policy, {
        placementStatus: student.placementStatus,
        ...student.placement,
        driveCtcPaise: target.driveCtcPaise,
      });
      if (!result.eligible) {
        throw new AppError('NOT_ELIGIBLE', 422, 'You do not meet this drive’s rules.', {
          reasons: result.reasons,
        });
      }

      const { profile, file } = await deps.resume.prepare(db, actor);
      let created: ApplicationWithEvents;
      try {
        created = await db.$transaction(async (tx) => {
          if (!(await deps.drives.isOpenForApplications(tx, target.driveId))) {
            throw closed('Registration for this drive has just closed.');
          }
          return repo(tx).create(
            { studentId: student.id, driveId: target.driveId, jobProfileId: target.jobProfileId },
            actor.id,
            {
              profileData: JSON.parse(JSON.stringify(profile)) as Prisma.InputJsonValue,
              resumeFileId: file.id,
            },
          );
        });
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw new AppError('ALREADY_APPLIED', 409, 'You have already applied for this role.');
        }
        throw err;
      }
      // After the commit, so a rolled-back apply never queues work.
      await deps.resume.render(file);
      return one(db, created);
    },

    async withdraw(db: TenantPrisma, actor: Actor, id: string): Promise<MyApplicationDto> {
      const student = await studentOf(db, actor);
      const application = await repo(db).findOwn(student.id, id);
      if (!application) throw notFound();
      if (!applicationTransition(application.status, 'WITHDRAW')) {
        throw new AppError(
          'INVALID_TRANSITION',
          409,
          'Only applications that are still waiting can be withdrawn.',
        );
      }
      await db.$transaction(async (tx) => {
        if (!(await deps.drives.isOpenForApplications(tx, application.driveId))) {
          throw closed('Registration has closed, so the application can no longer be withdrawn.');
        }
        const moved = await repo(tx).transition(id, 'APPLIED', 'WITHDRAWN', 'WITHDRAW', actor.id, {
          withdrawnAt: now(),
        });
        if (!moved) {
          throw new AppError('INVALID_TRANSITION', 409, 'This application changed meanwhile.');
        }
      });
      return one(db, await repo(db).withEvents(id));
    },

    async list(
      db: TenantPrisma,
      actor: Actor,
      query: MyApplicationsQuery,
    ): Promise<Paginated<MyApplicationDto>> {
      const student = await studentOf(db, actor);
      const rows = await repo(db).listForStudent(student.id, query);
      const page = rows.slice(0, query.limit);
      return {
        data: await present(db, page),
        nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      };
    },
  };
}

export type ApplicationsService = ReturnType<typeof createApplicationsService>;
