import { Prisma, type Offer, type TenantPrisma } from '@tnp/db';
import {
  acceptProblem,
  withdrawnOnAccept,
  type IssueOfferInput,
  type MyOfferDto,
  type OfferDto,
} from '@tnp/shared';
import type { Storage } from '../../config/storage.js';
import { AppError } from '../../utils/AppError.js';
import { addOutbox } from '../../utils/outbox.js';
import type { AnalyticsService } from '../analytics/index.js';
import type { ApplicationsService } from '../applications/index.js';
import type { AuditService } from '../audit/index.js';
import type { DrivesService } from '../drives/index.js';
import type { FilesService } from '../files/files.service.js';
import type { SettingsService } from '../institutions/settings.service.js';
import type { StudentsService } from '../students/students.service.js';
import { toMyOffer, toOffer } from './offers.dto.js';
import { createOffersRepository } from './offers.repository.js';

type Actor = { id: string; institutionId: string | null };

const notFound = () => new AppError('NOT_FOUND', 404, 'Offer not found.');
const moved = () => new AppError('INVALID_TRANSITION', 409, 'This offer changed meanwhile.');
const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

const PROBLEM_TEXT = {
  OFFER_LIMIT_REACHED: 'You already hold as many offers as the placement policy allows.',
  ALREADY_PLACED: 'You have accepted an offer, and the placement policy allows only one.',
  TIER_NOT_HIGHER:
    'You have accepted an offer; the placement policy allows another only in a higher tier.',
};

/** Offers: T&P issues them to selected applicants; students accept or decline before acceptBy. */
export function createOffersService(deps: {
  audit: Pick<AuditService, 'record'>;
  storage: Pick<Storage, 'viewUrl'>;
  applications: Pick<
    ApplicationsService,
    'find' | 'idsForStudent' | 'idsForDrive' | 'openForStudent' | 'autoWithdraw'
  >;
  students: Pick<StudentsService, 'eligibilityOf' | 'recordAcceptance'>;
  drives: Pick<DrivesService, 'jobProfileSummaries'>;
  settings: Pick<SettingsService, 'policy'>;
  files: Pick<FilesService, 'ownReadyUpload'>;
  analytics: Pick<AnalyticsService, 'invalidate'>;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());
  const repo = createOffersRepository;
  const record = (actor: Actor, action: string, entityId: string, after?: unknown) =>
    deps.audit.record({
      institutionId: actor.institutionId,
      actorId: actor.id,
      action,
      entityType: 'Offer',
      entityId,
      after,
    });

  const studentOf = async (db: TenantPrisma, actor: Actor) => {
    const student = await deps.students.eligibilityOf(db, actor.id);
    if (!student) throw new AppError('NOT_FOUND', 404, 'Student profile not found.');
    return student;
  };

  /** The student's offer, with the application it belongs to. */
  const ownOffer = async (db: TenantPrisma, actor: Actor, id: string) => {
    const student = await studentOf(db, actor);
    const offer = await repo(db).find(id);
    const application = offer && (await deps.applications.find(db, offer.applicationId));
    if (!offer || application?.studentId !== student.id) throw notFound();
    return { student, offer, application };
  };

  /** An ISSUED offer past its accept-by time expires now, and the student is told so. */
  const refuseIfExpired = async (db: TenantPrisma, offer: Offer) => {
    if (offer.acceptBy > now()) return;
    await db.$transaction((tx) =>
      repo(tx).transition(offer.id, 'ISSUED', 'EXPIRED', 'EXPIRE', null),
    );
    throw new AppError('OFFER_EXPIRED', 409, 'The time to respond to this offer has passed.');
  };

  const present = async (
    db: TenantPrisma,
    student: Awaited<ReturnType<typeof studentOf>>,
    offer: Offer,
    jobProfileId: string,
    withLetter: boolean,
  ): Promise<MyOfferDto> => {
    const [roles, policy, open] = await Promise.all([
      deps.drives.jobProfileSummaries(db, [jobProfileId]),
      deps.settings.policy(db),
      deps.applications.openForStudent(db, student.id, offer.applicationId),
    ]);
    const role = roles.get(jobProfileId);
    if (!role) throw notFound();
    const ctc = offer.ctcPaise === null ? 0 : Number(offer.ctcPaise);
    const issued = offer.status === 'ISSUED';
    return toMyOffer(offer, {
      drive: { id: role.drive.id, title: role.drive.title, company: role.drive.company },
      jobProfile: { id: role.jobProfile.id, title: role.jobProfile.title },
      letterUrl:
        withLetter && offer.offerLetterKey
          ? await deps.storage.viewUrl(offer.offerLetterKey, 'application/pdf')
          : null,
      ifAccepted: {
        blockedBy: issued
          ? acceptProblem(
              policy,
              {
                count: student.placement.offerCount,
                bestCtcPaise: student.placement.acceptedCtcPaise,
              },
              ctc,
            )
          : null,
        withdraws: issued ? withdrawnOnAccept(policy, ctc, open).length : 0,
      },
    });
  };

  return {
    /** An offer for a selected applicant; one per application. */
    async issue(
      db: TenantPrisma,
      actor: Actor,
      applicationId: string,
      input: IssueOfferInput,
      /** Whose upload the letter is, when someone else sent it in (a company's submission). */
      letterOwnerId: string = actor.id,
    ): Promise<OfferDto> {
      const application = await deps.applications.find(db, applicationId);
      if (!application) throw new AppError('NOT_FOUND', 404, 'Application not found.');
      if (application.status !== 'SELECTED') {
        throw new AppError(
          'INVALID_TRANSITION',
          409,
          'Only selected applicants can be made an offer.',
        );
      }
      const acceptBy = new Date(input.acceptBy);
      if (acceptBy <= now()) {
        const message = 'Choose an accept-by time in the future.';
        throw new AppError('VALIDATION_FAILED', 400, message, [{ path: 'acceptBy', message }]);
      }
      if (input.offerLetterKey) {
        await deps.files.ownReadyUpload(db, letterOwnerId, input.offerLetterKey, 'OFFER_LETTER');
      }
      try {
        const offer = await db.$transaction(async (tx) => {
          const created = await repo(tx).create({
            applicationId,
            ctcPaise: input.ctcPaise ?? null,
            stipendPaise: input.stipendPaise ?? null,
            joiningDate: input.joiningDate ? new Date(`${input.joiningDate}T00:00:00Z`) : null,
            offerLetterKey: input.offerLetterKey ?? null,
            acceptBy,
            issuedById: actor.id,
          });
          await repo(tx).audit(record(actor, 'offer.issue', created.id, input));
          await addOutbox(tx, { type: 'OFFER_ISSUED', payload: { offerId: created.id } });
          return created;
        });
        return toOffer(offer);
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw new AppError('CONFLICT', 409, 'This applicant already has an offer.');
        }
        throw err;
      }
    },

    async revoke(db: TenantPrisma, actor: Actor, id: string): Promise<OfferDto> {
      const offer = await repo(db).find(id);
      if (!offer) throw notFound();
      if (offer.status !== 'ISSUED') {
        throw new AppError(
          'INVALID_TRANSITION',
          409,
          'Only an offer still waiting can be revoked.',
        );
      }
      await db.$transaction(async (tx) => {
        if (!(await repo(tx).transition(id, 'ISSUED', 'REVOKED', 'REVOKE', actor.id)))
          throw moved();
        await repo(tx).audit(record(actor, 'offer.revoke', id));
      });
      return toOffer({ ...offer, status: 'REVOKED' });
    },

    /** The offers made to a drive's applicants. */
    async forDrive(db: TenantPrisma, driveId: string): Promise<OfferDto[]> {
      const ids = await deps.applications.idsForDrive(db, driveId);
      return (await repo(db).forApplications(ids)).map(toOffer);
    },

    async mine(db: TenantPrisma, actor: Actor): Promise<MyOfferDto[]> {
      const student = await studentOf(db, actor);
      const offers = await repo(db).forApplications(
        await deps.applications.idsForStudent(db, student.id),
      );
      return Promise.all(
        offers.map(async (offer) => {
          const application = await deps.applications.find(db, offer.applicationId);
          return present(db, student, offer, application?.jobProfileId ?? '', false);
        }),
      );
    },

    async one(db: TenantPrisma, actor: Actor, id: string): Promise<MyOfferDto> {
      const { student, offer, application } = await ownOffer(db, actor, id);
      return present(db, student, offer, application.jobProfileId, true);
    },

    /**
     * Accepts within accept-by, if the placement policy allows it. The student is then placed,
     * and with block-after-accept their other open applications are withdrawn (except roles in
     * a higher tier when upgrades are allowed). All of it happens together.
     */
    async accept(db: TenantPrisma, actor: Actor, id: string): Promise<MyOfferDto> {
      const { student, offer, application } = await ownOffer(db, actor, id);
      if (offer.status !== 'ISSUED') {
        throw new AppError('INVALID_TRANSITION', 409, 'This offer can no longer be accepted.');
      }
      await refuseIfExpired(db, offer);
      const policy = await deps.settings.policy(db);
      const ctc = offer.ctcPaise === null ? 0 : Number(offer.ctcPaise);
      const problem = acceptProblem(
        policy,
        { count: student.placement.offerCount, bestCtcPaise: student.placement.acceptedCtcPaise },
        ctc,
      );
      if (problem) {
        throw new AppError('OFFER_NOT_ACCEPTABLE', 409, PROBLEM_TEXT[problem], { reason: problem });
      }
      const open = await deps.applications.openForStudent(db, student.id, offer.applicationId);
      const withdraw = new Set(withdrawnOnAccept(policy, ctc, open));

      await db.$transaction(async (tx) => {
        const accepted = await repo(tx).transition(id, 'ISSUED', 'ACCEPTED', 'ACCEPT', actor.id, {
          respondedAt: now(),
        });
        if (!accepted) throw moved();
        await deps.students.recordAcceptance(tx, student.id, offer.ctcPaise);
        await deps.applications.autoWithdraw(
          tx,
          open.filter((a) => withdraw.has(a.id)),
          actor.id,
          'Withdrawn by the placement policy: another offer was accepted.',
        );
      });
      // One more student is placed, so the cached placement figures no longer hold.
      if (actor.institutionId) await deps.analytics.invalidate(actor.institutionId);
      const after = await ownOffer(db, actor, id);
      return present(db, after.student, after.offer, application.jobProfileId, true);
    },

    async decline(db: TenantPrisma, actor: Actor, id: string): Promise<MyOfferDto> {
      const { student, offer, application } = await ownOffer(db, actor, id);
      if (offer.status !== 'ISSUED') {
        throw new AppError('INVALID_TRANSITION', 409, 'This offer can no longer be declined.');
      }
      await refuseIfExpired(db, offer);
      await db.$transaction(async (tx) => {
        const declined = await repo(tx).transition(id, 'ISSUED', 'DECLINED', 'DECLINE', actor.id, {
          respondedAt: now(),
        });
        if (!declined) throw moved();
      });
      const after = await repo(db).find(id);
      if (!after) throw notFound();
      return present(db, student, after, application.jobProfileId, true);
    },
  };
}

export type OffersService = ReturnType<typeof createOffersService>;
