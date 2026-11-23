import type { Prisma, TenantPrisma, VerificationStatus } from '@tnp/db';
import type { OutboxEventInput, VerificationQueueQuery } from '@tnp/shared';
import { addOutbox } from '../../utils/outbox.js';

type AuditRow = Prisma.AuditLogUncheckedCreateInput;
type Tx = Parameters<Parameters<TenantPrisma['$transaction']>[0]>[0];

/** What deciding on a profile needs: its status and everything completeness looks at. */
const forReview = {
  user: { select: { id: true } },
  academics: { select: { level: true } },
  // Nested reads are not filtered by the tenant client, so soft deletes are excluded here.
  documents: { where: { deletedAt: null }, select: { id: true, type: true, status: true } },
} satisfies Prisma.StudentProfileInclude;
export type ProfileForReview = Prisma.StudentProfileGetPayload<{ include: typeof forReview }>;

export type Move = {
  studentId: string;
  from: VerificationStatus;
  to: VerificationStatus;
  actorId: string;
  note?: string;
  /** Extra profile fields written with the status. */
  data?: Prisma.StudentProfileUncheckedUpdateManyInput;
  audit?: AuditRow;
  /** Added to the outbox in the same transaction, so it exists only if the move does. */
  outbox?: OutboxEventInput;
};

/**
 * Moves the profile from `from` to `to` and records the event. False when the profile is no
 * longer in `from` (someone else acted first), and then nothing is written.
 */
async function move(tx: Tx, m: Move) {
  const { count } = await tx.studentProfile.updateMany({
    where: { id: m.studentId, verificationStatus: m.from },
    data: { ...m.data, verificationStatus: m.to },
  });
  if (count === 0) return false;
  await tx.verificationEvent.create({
    data: {
      studentId: m.studentId,
      fromStatus: m.from,
      toStatus: m.to,
      actorId: m.actorId,
      note: m.note ?? null,
    } as Prisma.VerificationEventUncheckedCreateInput,
  });
  if (m.audit) await tx.auditLog.create({ data: m.audit });
  if (m.outbox) await addOutbox(tx, m.outbox);
  return true;
}

/** Every query goes through the request's tenant client, so it only sees this institution. */
export function createVerificationRepository(db: TenantPrisma) {
  return {
    profileById: (id: string) => db.studentProfile.findFirst({ where: { id }, include: forReview }),
    profileByUser: (userId: string) =>
      db.studentProfile.findFirst({ where: { userId }, include: forReview }),

    move: (m: Move) => db.$transaction((tx) => move(tx, m)),

    /** Verifies the profile and, with it, every document still waiting for review. */
    verify: (m: Move, documentAudit: (docId: string) => AuditRow) =>
      db.$transaction(async (tx) => {
        if (!(await move(tx, m))) return false;
        const pending = await tx.document.findMany({
          where: { studentId: m.studentId, status: 'PENDING', deletedAt: null },
          select: { id: true },
        });
        const verifiedAt = new Date();
        await tx.document.updateMany({
          where: { id: { in: pending.map((d) => d.id) } },
          data: { status: 'VERIFIED', verifiedById: m.actorId, verifiedAt },
        });
        if (pending.length > 0) {
          await tx.auditLog.createMany({ data: pending.map((d) => documentAudit(d.id)) });
        }
        return true;
      }),

    queue: ({ status, departmentId, graduationYear, cursor, limit }: VerificationQueueQuery) =>
      db.studentProfile.findMany({
        where: { verificationStatus: status, departmentId, graduationYear },
        select: {
          id: true,
          regNo: true,
          graduationYear: true,
          verificationStatus: true,
          profileCompleted: true,
          submittedAt: true,
          user: { select: { name: true } },
          department: { select: { id: true, code: true } },
          _count: {
            select: {
              documents: { where: { status: 'PENDING', deletedAt: null } },
              changeRequests: { where: { status: 'PENDING' } },
            },
          },
        },
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
      }),

    document: (studentId: string, id: string) =>
      db.document.findFirst({ where: { id, studentId } }),

    /** Records the review of a pending document; false when it was already reviewed. */
    reviewDocument: (
      id: string,
      data: {
        status: 'VERIFIED' | 'REJECTED';
        rejectionReason: string | null;
        verifiedById: string;
      },
      audit: AuditRow,
    ) =>
      db.$transaction(async (tx) => {
        const { count } = await tx.document.updateMany({
          where: { id, status: 'PENDING' },
          data: { ...data, verifiedAt: new Date() },
        });
        if (count === 0) return false;
        await tx.auditLog.create({ data: audit });
        return true;
      }),

    latestComment: (studentId: string) =>
      db.verificationEvent.findFirst({
        where: { studentId, toStatus: 'CHANGES_REQUESTED' },
        orderBy: { createdAt: 'desc' },
        select: { note: true },
      }),

    changeRequestsOf: (studentId: string) =>
      db.changeRequest.findMany({ where: { studentId }, orderBy: { createdAt: 'desc' }, take: 20 }),

    hasPendingChangeRequest: async (studentId: string) =>
      (await db.changeRequest.count({ where: { studentId, status: 'PENDING' } })) > 0,

    createChangeRequest: (data: {
      studentId: string;
      changes: Prisma.InputJsonValue;
      reason: string;
    }) => db.changeRequest.create({ data: data as Prisma.ChangeRequestUncheckedCreateInput }),

    changeRequest: (id: string) =>
      db.changeRequest.findFirst({
        where: { id },
        include: { student: { select: { id: true, verificationStatus: true } } },
      }),

    changeRequestQueue: (
      status: 'PENDING' | 'APPROVED' | 'REJECTED',
      cursor: string | undefined,
      limit: number,
    ) =>
      db.changeRequest.findMany({
        where: { status },
        include: {
          student: {
            select: {
              id: true,
              regNo: true,
              user: { select: { name: true } },
              department: { select: { code: true } },
            },
          },
        },
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),

    /**
     * Closes a pending change request. On approval its values are written to the profile and
     * the profile goes back to SUBMITTED, in the same transaction. False if it was not pending
     * or the profile moved on.
     */
    reviewChangeRequest: (
      id: string,
      review: { status: 'APPROVED' | 'REJECTED'; reviewNote: string | null; reviewedById: string },
      audit: AuditRow,
      apply?: Move,
    ) =>
      db.$transaction(async (tx) => {
        const { count } = await tx.changeRequest.updateMany({
          where: { id, status: 'PENDING' },
          data: { ...review, reviewedAt: new Date() },
        });
        if (count === 0) return false;
        if (apply && !(await move(tx, apply))) throw new MovedOnError();
        await tx.auditLog.create({ data: audit });
        return true;
      }),
  };
}

/** Thrown inside a transaction to roll it back when the profile changed status meanwhile. */
export class MovedOnError extends Error {}

export type VerificationRepository = ReturnType<typeof createVerificationRepository>;
