import type { Prisma } from '@tnp/db';
import type { OfferSubmissionStatus, OfferSubmissionsQuery } from '@tnp/shared';
import type { TenantTx } from '../../utils/db.js';

// institutionId is stamped by the tenant client on every create.
const owned = <T>(data: T) => data as T & { institutionId: string };

const SUBMISSION = {
  id: true,
  applicationId: true,
  status: true,
  ctcPaise: true,
  stipendPaise: true,
  joiningDate: true,
  offerLetterKey: true,
  submittedById: true,
  note: true,
  reviewNote: true,
  reviewedAt: true,
  offerId: true,
  createdAt: true,
  updatedAt: true,
  application: { select: { driveId: true } },
} satisfies Prisma.OfferSubmissionSelect;

export type SubmissionRow = Prisma.OfferSubmissionGetPayload<{ select: typeof SUBMISSION }>;

/** Drive assignments and offer submissions: all Prisma access for the recruiter portal. */
export function createRecruitersRepository(db: TenantTx) {
  return {
    /** The drives one company user may see, newest first. */
    assignedDriveIds: (userId: string) =>
      db.driveRecruiter
        .findMany({ where: { userId }, select: { driveId: true }, orderBy: { createdAt: 'desc' } })
        .then((rows) => rows.map((r) => r.driveId)),

    isAssigned: (driveId: string, userId: string) =>
      db.driveRecruiter.count({ where: { driveId, userId } }).then((n) => n > 0),

    recruiterIdsForDrive: (driveId: string) =>
      db.driveRecruiter
        .findMany({ where: { driveId }, select: { userId: true }, orderBy: { createdAt: 'asc' } })
        .then((rows) => rows.map((r) => r.userId)),

    /** Replaces a drive's assignments; the rows that stay are left alone. */
    async setForDrive(driveId: string, userIds: string[], createdById: string) {
      await db.driveRecruiter.deleteMany({ where: { driveId, userId: { notIn: userIds } } });
      if (userIds.length > 0) {
        await db.driveRecruiter.createMany({
          data: userIds.map((userId) => owned({ driveId, userId, createdById })),
          skipDuplicates: true,
        });
      }
    },

    submissionById: (id: string) =>
      db.offerSubmission.findFirst({ where: { id }, select: SUBMISSION }),

    submissionForApplication: (applicationId: string) =>
      db.offerSubmission.findFirst({ where: { applicationId }, select: SUBMISSION }),

    /**
     * Submissions, newest first. `onlyDriveIds` is how a recruiter's list is kept to their own
     * drives; T&P passes none and sees the whole college.
     */
    submissions: ({ driveId, status }: OfferSubmissionsQuery, onlyDriveIds?: string[]) =>
      db.offerSubmission.findMany({
        where: {
          ...(status ? { status } : {}),
          application: {
            ...(driveId ? { driveId } : {}),
            ...(onlyDriveIds ? { driveId: { in: driveId ? [driveId] : onlyDriveIds } } : {}),
          },
        },
        select: SUBMISSION,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 200,
      }),

    createSubmission: (
      data: Omit<Prisma.OfferSubmissionUncheckedCreateInput, 'institutionId'>,
    ): Promise<SubmissionRow> =>
      db.offerSubmission.create({ data: owned(data), select: SUBMISSION }),

    /** Only a submission still waiting can change; 0 rows means T&P answered it meanwhile. */
    updatePending: (id: string, data: Prisma.OfferSubmissionUncheckedUpdateManyInput) =>
      db.offerSubmission
        .updateMany({ where: { id, status: 'PENDING' }, data })
        .then((r) => r.count),

    /** Puts a rejected submission back in front of T&P with new contents. */
    resubmit: (id: string, data: Prisma.OfferSubmissionUncheckedUpdateManyInput) =>
      db.offerSubmission
        .updateMany({
          where: { id, status: 'REJECTED' },
          data: {
            ...data,
            status: 'PENDING',
            reviewNote: null,
            reviewedAt: null,
            reviewedById: null,
            offerId: null,
          },
        })
        .then((r) => r.count),

    reviewed: (
      id: string,
      status: Extract<OfferSubmissionStatus, 'APPROVED' | 'REJECTED'>,
      data: { reviewedById: string; reviewedAt: Date; reviewNote: string | null; offerId?: string },
    ) =>
      db.offerSubmission
        .updateMany({ where: { id, status: 'PENDING' }, data: { status, ...data } })
        .then((r) => r.count),

    audit: (row: Prisma.AuditLogUncheckedCreateInput) => db.auditLog.create({ data: row }),
  };
}

export type RecruitersRepository = ReturnType<typeof createRecruitersRepository>;
