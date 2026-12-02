import type { TenantPrisma } from '@tnp/db';
import type {
  ApproveOfferSubmissionInput,
  DriveApplicantsDto,
  DriveApplicationsQuery,
  ExportJobDto,
  InviteRecruiterInput,
  OfferSubmissionDto,
  OfferSubmissionsQuery,
  RecruiterDriveDto,
  RejectOfferSubmissionInput,
  RoundResultsInput,
  SetDriveRecruitersInput,
  SubmitOfferInput,
  UserSummary,
} from '@tnp/shared';
import type { Storage } from '../../config/storage.js';
import { AppError } from '../../utils/AppError.js';
import type { ApplicationsService } from '../applications/index.js';
import type { RoundsService } from '../applications/rounds.service.js';
import type { AuditService } from '../audit/index.js';
import type { CompaniesService } from '../companies/index.js';
import type { DrivesService } from '../drives/index.js';
import type { ExportsService } from '../exports/index.js';
import type { FilesService } from '../files/files.service.js';
import type { SettingsService } from '../institutions/settings.service.js';
import type { OffersService } from '../offers/index.js';
import type { UsersService } from '../users/users.service.js';
import { toOfferSubmission } from './recruiters.dto.js';
import { createRecruitersRepository } from './recruiters.repository.js';

type Actor = { id: string; institutionId: string | null };

/** A drive the recruiter is not assigned to is as good as missing. */
const noDrive = () => new AppError('NOT_FOUND', 404, 'Drive not found.');
const noApplication = () => new AppError('NOT_FOUND', 404, 'Application not found.');
const noSubmission = () => new AppError('NOT_FOUND', 404, 'Offer submission not found.');

const invalid = (path: string, message: string) =>
  new AppError('VALIDATION_FAILED', 400, message, [{ path, message }]);

/**
 * The company portal. A recruiter sees exactly the drives T&P assigned them and the applicants
 * of those drives: every call here starts by checking the assignment, so no other student, drive
 * or company is reachable. T&P's own endpoints for inviting company users and assigning drives
 * live here too, because they are the same feature.
 */
export function createRecruitersService(deps: {
  audit: Pick<AuditService, 'record'>;
  users: Pick<UsersService, 'inviteRecruiter' | 'recruitersOf' | 'recruiterIdsOfCompany'>;
  companies: Pick<CompaniesService, 'get'>;
  drives: Pick<DrivesService, 'get' | 'roundContext'>;
  rounds: Pick<RoundsService, 'applicants' | 'record'>;
  applications: Pick<ApplicationsService, 'find' | 'idsForDrive' | 'snapshotFile'>;
  offers: Pick<OffersService, 'issue'>;
  exports: Pick<ExportsService, 'create' | 'get' | 'downloadUrl'>;
  files: Pick<FilesService, 'ownReadyUpload'>;
  settings: Pick<SettingsService, 'institution'>;
  storage: Pick<Storage, 'viewUrl'>;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());
  const repo = createRecruitersRepository;
  const record = (
    actor: Actor,
    action: string,
    entityType: string,
    entityId: string,
    after?: unknown,
  ) =>
    deps.audit.record({
      institutionId: actor.institutionId,
      actorId: actor.id,
      action,
      entityType,
      entityId,
      after,
    });

  /** The drive, if this recruiter is assigned to it; a 404 otherwise. */
  const assignedDrive = async (db: TenantPrisma, actor: Actor, driveId: string) => {
    if (!(await repo(db).isAssigned(driveId, actor.id))) throw noDrive();
    return deps.drives.get(db, driveId);
  };

  /** The application, if it belongs to a drive this recruiter is assigned to. */
  const assignedApplication = async (db: TenantPrisma, actor: Actor, applicationId: string) => {
    const application = await deps.applications.find(db, applicationId);
    if (!application) throw noApplication();
    if (!(await repo(db).isAssigned(application.driveId, actor.id))) throw noApplication();
    return application;
  };

  const present = async (
    db: TenantPrisma,
    drive: Awaited<ReturnType<DrivesService['get']>>,
    institutionName: string,
  ): Promise<RecruiterDriveDto> => ({
    id: drive.id,
    title: drive.title,
    description: drive.description,
    companyName: drive.company.name,
    institutionName,
    status: drive.status,
    location: drive.location,
    registrationOpensAt: drive.registrationOpensAt,
    registrationClosesAt: drive.registrationClosesAt,
    jobProfiles: drive.jobProfiles,
    rounds: drive.rounds,
    applicantCount: (await deps.applications.idsForDrive(db, drive.id)).length,
  });

  /** The company users assigned to a drive, as summaries. */
  const recruitersOfDrive = async (db: TenantPrisma, driveId: string) => {
    const drive = await deps.drives.get(db, driveId);
    const ids = await repo(db).recruiterIdsForDrive(driveId);
    const recruiters = await deps.users.recruitersOf(db, drive.company.id);
    return { drive, recruiters: recruiters.filter((r) => ids.includes(r.id)) };
  };

  return {
    // ───────── T&P: company users and who sees which drive ─────────

    /** Invites a company user and links them to the company; they still see no drive. */
    async invite(
      db: TenantPrisma,
      actor: Actor,
      companyId: string,
      input: InviteRecruiterInput,
    ): Promise<UserSummary> {
      await deps.companies.get(db, companyId);
      return deps.users.inviteRecruiter(db, actor, companyId, input);
    },

    async listForCompany(db: TenantPrisma, companyId: string): Promise<UserSummary[]> {
      await deps.companies.get(db, companyId);
      return deps.users.recruitersOf(db, companyId);
    },

    /** The company users assigned to a drive. */
    forDrive: async (db: TenantPrisma, driveId: string): Promise<UserSummary[]> =>
      (await recruitersOfDrive(db, driveId)).recruiters,

    /** Replaces the drive's assignments. Only recruiters of the drive's own company qualify. */
    async setForDrive(
      db: TenantPrisma,
      actor: Actor,
      driveId: string,
      { userIds }: SetDriveRecruitersInput,
    ): Promise<UserSummary[]> {
      const drive = await deps.drives.get(db, driveId);
      const allowed = await deps.users.recruiterIdsOfCompany(db, drive.company.id, userIds);
      if (allowed.length !== userIds.length) {
        throw invalid('userIds', 'Choose company users of this drive’s company.');
      }
      await db.$transaction(async (tx) => {
        await repo(tx).setForDrive(driveId, allowed, actor.id);
        await repo(tx).audit(
          record(actor, 'drive.recruiters_set', 'Drive', driveId, { userIds: allowed }),
        );
      });
      return (await recruitersOfDrive(db, driveId)).recruiters;
    },

    // ───────── T&P: reviewing what a company sent ─────────

    async submissions(
      db: TenantPrisma,
      query: OfferSubmissionsQuery,
    ): Promise<OfferSubmissionDto[]> {
      return (await repo(db).submissions(query)).map(toOfferSubmission);
    },

    /** Issues the offer from the company's paperwork, with T&P's terms over it. */
    async approve(
      db: TenantPrisma,
      actor: Actor,
      id: string,
      input: ApproveOfferSubmissionInput,
    ): Promise<OfferSubmissionDto> {
      const row = await repo(db).submissionById(id);
      if (!row) throw noSubmission();
      if (row.status !== 'PENDING') {
        throw new AppError('INVALID_TRANSITION', 409, 'This submission has already been answered.');
      }
      const submitted = toOfferSubmission(row);
      const ctcPaise = input.ctcPaise ?? submitted.ctcPaise;
      const stipendPaise = input.stipendPaise ?? submitted.stipendPaise;
      if (ctcPaise === null && stipendPaise === null) {
        throw invalid('ctcPaise', 'Give the CTC, the stipend, or both.');
      }
      // The offer is issued first: an application can hold only one, so a retry after a failure
      // here cannot issue a second one.
      const offer = await deps.offers.issue(
        db,
        actor,
        row.applicationId,
        {
          ctcPaise,
          stipendPaise,
          joiningDate: input.joiningDate ?? submitted.joiningDate,
          offerLetterKey: row.offerLetterKey,
          acceptBy: input.acceptBy,
        },
        // The letter was uploaded by the company user who sent the submission, not by T&P.
        row.submittedById,
      );
      const reviewedAt = now();
      const changed = await repo(db).reviewed(id, 'APPROVED', {
        reviewedById: actor.id,
        reviewedAt,
        reviewNote: null,
        offerId: offer.id,
      });
      if (changed === 0) {
        throw new AppError('INVALID_TRANSITION', 409, 'This submission changed meanwhile.');
      }
      await repo(db).audit(
        record(actor, 'offer_submission.approve', 'OfferSubmission', id, { offerId: offer.id }),
      );
      return {
        ...submitted,
        status: 'APPROVED',
        ctcPaise,
        stipendPaise,
        offerId: offer.id,
        reviewedAt: reviewedAt.toISOString(),
      };
    },

    async reject(
      db: TenantPrisma,
      actor: Actor,
      id: string,
      { note }: RejectOfferSubmissionInput,
    ): Promise<OfferSubmissionDto> {
      const row = await repo(db).submissionById(id);
      if (!row) throw noSubmission();
      const reviewedAt = now();
      const reviewNote = note ?? null;
      const changed = await repo(db).reviewed(id, 'REJECTED', {
        reviewedById: actor.id,
        reviewedAt,
        reviewNote,
      });
      if (changed === 0) {
        throw new AppError('INVALID_TRANSITION', 409, 'This submission has already been answered.');
      }
      await repo(db).audit(
        record(actor, 'offer_submission.reject', 'OfferSubmission', id, { note: reviewNote }),
      );
      return {
        ...toOfferSubmission(row),
        status: 'REJECTED',
        reviewNote,
        reviewedAt: reviewedAt.toISOString(),
      };
    },

    // ───────── The company's own portal ─────────

    /** Every drive this company user was given, newest assignment first. */
    async myDrives(db: TenantPrisma, actor: Actor): Promise<RecruiterDriveDto[]> {
      const ids = await repo(db).assignedDriveIds(actor.id);
      if (ids.length === 0) return [];
      const institutionName = (await deps.settings.institution(db)).name;
      const drives = [];
      for (const id of ids) {
        // A drive deleted after it was assigned simply drops out of the list; anything else
        // that went wrong is still an error, not an empty portal.
        const drive = await deps.drives.get(db, id).catch((error: unknown) => {
          if (error instanceof AppError && error.code === 'NOT_FOUND') return null;
          throw error;
        });
        if (drive) drives.push(await present(db, drive, institutionName));
      }
      return drives;
    },

    async myDrive(db: TenantPrisma, actor: Actor, driveId: string): Promise<RecruiterDriveDto> {
      const drive = await assignedDrive(db, actor, driveId);
      return present(db, drive, (await deps.settings.institution(db)).name);
    },

    /** The drive's applicants, exactly as T&P sees them. */
    async applicants(
      db: TenantPrisma,
      actor: Actor,
      driveId: string,
      query: DriveApplicationsQuery,
    ): Promise<DriveApplicantsDto> {
      await assignedDrive(db, actor, driveId);
      return deps.rounds.applicants(db, driveId, query);
    },

    /**
     * A 10-minute link to the résumé the applicant froze when they applied. Handing a student's
     * résumé to an outside company is a data release, so it goes in the audit log.
     */
    async resumeUrl(db: TenantPrisma, actor: Actor, applicationId: string): Promise<string> {
      await assignedApplication(db, actor, applicationId);
      const file = await deps.applications.snapshotFile(db, applicationId);
      if (!file?.storageKey || file.status !== 'READY') {
        throw new AppError('NOT_FOUND', 404, 'This applicant has no résumé to show yet.');
      }
      const url = await deps.storage.viewUrl(file.storageKey, 'application/pdf');
      await repo(db).audit(record(actor, 'recruiter.resume_view', 'Application', applicationId));
      return url;
    },

    /** Records a round's results, under the same rules T&P works by. */
    async recordResults(db: TenantPrisma, actor: Actor, roundId: string, input: RoundResultsInput) {
      const context = await deps.drives.roundContext(db, roundId);
      if (!context) throw new AppError('NOT_FOUND', 404, 'Round not found.');
      if (!(await repo(db).isAssigned(context.driveId, actor.id))) {
        throw new AppError('NOT_FOUND', 404, 'Round not found.');
      }
      return deps.rounds.record(db, actor, roundId, input);
    },

    /** All of the drive's applicants' résumés as one ZIP, built by the worker. */
    async requestResumeZip(db: TenantPrisma, actor: Actor, driveId: string): Promise<ExportJobDto> {
      await assignedDrive(db, actor, driveId);
      return deps.exports.create(db, actor, {
        type: 'applicants',
        format: 'zip',
        driveId,
        includePii: false,
      });
    },

    /** Only the recruiter's own ZIP requests, never T&P's exports. */
    myExport: (db: TenantPrisma, actor: Actor, id: string) => deps.exports.get(db, id, actor.id),

    myExportUrl: (db: TenantPrisma, actor: Actor, id: string) =>
      deps.exports.downloadUrl(db, id, actor.id),

    /**
     * The company's own paperwork for a selected applicant. Nothing in it is required, and the
     * student sees none of it until T&P approves it.
     */
    async submitOffer(
      db: TenantPrisma,
      actor: Actor,
      applicationId: string,
      input: SubmitOfferInput,
    ): Promise<OfferSubmissionDto> {
      const application = await assignedApplication(db, actor, applicationId);
      if (application.status !== 'SELECTED') {
        throw new AppError(
          'INVALID_TRANSITION',
          409,
          'Only a selected applicant can be made an offer.',
        );
      }
      if (input.offerLetterKey) {
        await deps.files.ownReadyUpload(db, actor.id, input.offerLetterKey, 'OFFER_LETTER');
      }
      const fields = {
        ctcPaise: input.ctcPaise ?? null,
        stipendPaise: input.stipendPaise ?? null,
        joiningDate: input.joiningDate ? new Date(`${input.joiningDate}T00:00:00Z`) : null,
        offerLetterKey: input.offerLetterKey ?? null,
        note: input.note ?? null,
      };

      const existing = await repo(db).submissionForApplication(applicationId);
      if (existing?.status === 'APPROVED') {
        throw new AppError('CONFLICT', 409, 'T&P has already released this offer.');
      }
      if (existing) {
        // A rejected submission can be sent again, which puts it back in front of T&P.
        const changed =
          existing.status === 'PENDING'
            ? await repo(db).updatePending(existing.id, fields)
            : await repo(db).resubmit(existing.id, fields);
        if (changed === 0) {
          throw new AppError('CONFLICT', 409, 'This submission changed meanwhile.');
        }
        const row = await repo(db).submissionById(existing.id);
        if (!row) throw noSubmission();
        await repo(db).audit(
          record(actor, 'offer_submission.submit', 'OfferSubmission', row.id, {
            applicationId,
            hasLetter: fields.offerLetterKey !== null,
          }),
        );
        return toOfferSubmission(row);
      }

      const row = await db.$transaction(async (tx) => {
        const created = await repo(tx).createSubmission({
          applicationId,
          ...fields,
          submittedById: actor.id,
        });
        await repo(tx).audit(
          record(actor, 'offer_submission.submit', 'OfferSubmission', created.id, {
            applicationId,
            hasLetter: fields.offerLetterKey !== null,
          }),
        );
        return created;
      });
      return toOfferSubmission(row);
    },

    /** The company's own submissions, for the drives it was given. */
    async mySubmissions(
      db: TenantPrisma,
      actor: Actor,
      query: OfferSubmissionsQuery,
    ): Promise<OfferSubmissionDto[]> {
      const ids = await repo(db).assignedDriveIds(actor.id);
      if (query.driveId && !ids.includes(query.driveId)) throw noDrive();
      if (ids.length === 0) return [];
      return (await repo(db).submissions(query, ids)).map(toOfferSubmission);
    },
  };
}

export type RecruitersService = ReturnType<typeof createRecruitersService>;
