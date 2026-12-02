import type { ApplicationStatus, Prisma, RoundOutcome } from '@tnp/db';
import type { MyApplicationsQuery } from '@tnp/shared';
import type { TenantTx } from '../../utils/db.js';

// institutionId is stamped by the tenant client on every create.
const owned = <T>(data: T) => data as T & { institutionId: string };

const withEvents = {
  events: { orderBy: { createdAt: 'asc' } },
  results: { select: { roundId: true, outcome: true } },
} satisfies Prisma.ApplicationInclude;

/** All application access; pass the transaction client to write inside one. */
export function createApplicationsRepository(db: TenantTx) {
  return {
    /** The application with its first event and the resume snapshot. */
    create: async (
      data: { studentId: string; driveId: string; jobProfileId: string },
      actorId: string,
      snapshot: { profileData: Prisma.InputJsonValue; resumeFileId: string },
    ) => {
      const application = await db.application.create({ data: owned(data) });
      const event = await db.applicationEvent.create({
        data: owned({
          applicationId: application.id,
          event: 'APPLY',
          fromStatus: null,
          toStatus: 'APPLIED' as const,
          actorId,
        }),
      });
      await db.resumeSnapshot.create({
        data: owned({ applicationId: application.id, ...snapshot }),
      });
      return { ...application, events: [event], results: [] };
    },

    findOwn: (studentId: string, id: string) =>
      db.application.findFirst({ where: { id, studentId } }),

    /**
     * Moves the application from `from` to `to` with its history row; false when it is no longer
     * in `from`.
     */
    transition: async (
      id: string,
      from: ApplicationStatus,
      to: ApplicationStatus,
      event: string,
      actorId: string | null,
      extra: Prisma.ApplicationUncheckedUpdateManyInput = {},
      note: string | null = null,
    ) => {
      const { count } = await db.application.updateMany({
        where: { id, status: from },
        data: { ...extra, status: to },
      });
      if (count === 0) return false;
      await db.applicationEvent.create({
        data: owned({ applicationId: id, event, fromStatus: from, toStatus: to, actorId, note }),
      });
      return true;
    },

    withEvents: (id: string) => db.application.findFirst({ where: { id }, include: withEvents }),

    find: (id: string) => db.application.findFirst({ where: { id } }),

    idsForStudent: async (studentId: string) =>
      (await db.application.findMany({ where: { studentId }, select: { id: true } })).map(
        (a) => a.id,
      ),

    idsForDrive: async (driveId: string) =>
      (await db.application.findMany({ where: { driveId }, select: { id: true } })).map(
        (a) => a.id,
      ),

    /** The storage key of the résumé frozen when the application was made, if it has one. */
    snapshotKey: async (applicationId: string) =>
      (
        await db.resumeSnapshot.findFirst({
          where: { applicationId },
          select: { resumeFile: { select: { storageKey: true, status: true } } },
        })
      )?.resumeFile ?? null,

    /** The student's applications still in the running, other than `exceptId`. */
    openForStudent: (studentId: string, exceptId: string) =>
      db.application.findMany({
        where: {
          studentId,
          id: { not: exceptId },
          status: { in: ['APPLIED', 'SHORTLISTED', 'IN_ROUNDS'] },
        },
        select: { id: true, status: true, jobProfileId: true },
      }),

    /** A drive's applications (all, or the given ids) with their round results. */
    forDrive: (driveId: string, ids?: string[]) =>
      db.application.findMany({
        where: { driveId, ...(ids ? { id: { in: ids } } : {}) },
        include: { results: { select: { roundId: true, outcome: true, remarks: true } } },
        orderBy: [{ appliedAt: 'asc' }, { id: 'asc' }],
      }),

    recordResults: (
      rows: {
        roundId: string;
        applicationId: string;
        outcome: RoundOutcome;
        remarks: string | null;
        recordedById: string;
      }[],
    ) => db.roundResult.createMany({ data: rows.map(owned) }),

    /**
     * Moves many applications from `from` to `to` with a history row each; the number moved,
     * which is less than `ids.length` when some were no longer in `from`.
     */
    async transitionMany(
      ids: string[],
      from: ApplicationStatus,
      to: ApplicationStatus,
      event: string,
      actorId: string,
      note: string,
    ) {
      const { count } = await db.application.updateMany({
        where: { id: { in: ids }, status: from },
        data: { status: to },
      });
      await db.applicationEvent.createMany({
        data: ids.map((applicationId) =>
          owned({ applicationId, event, fromStatus: from, toStatus: to, actorId, note }),
        ),
      });
      return count;
    },

    audit: (row: Prisma.AuditLogUncheckedCreateInput) => db.auditLog.create({ data: row }),

    listForStudent: (studentId: string, { status, cursor, limit }: MyApplicationsQuery) =>
      db.application.findMany({
        where: { studentId, status },
        include: withEvents,
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: [{ appliedAt: 'desc' }, { id: 'desc' }],
      }),
  };
}

export type ApplicationWithEvents = Prisma.ApplicationGetPayload<{ include: typeof withEvents }>;
