import type { Prisma, TenantPrisma } from '@tnp/db';
import type {
  DriveQuery,
  DriveStatus,
  JobProfileInput,
  OutboxEventInput,
  RoundInput,
} from '@tnp/shared';
import { addOutbox } from '../../utils/outbox.js';

type AuditRow = Prisma.AuditLogUncheckedCreateInput;
import type { TenantTx as Tx } from '../../utils/db.js';

export const driveInclude = {
  company: { select: { id: true, name: true } },
  jobProfiles: { orderBy: { createdAt: 'asc' } },
  rounds: { orderBy: { sequence: 'asc' } },
  events: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.DriveInclude;
export type DriveRow = Prisma.DriveGetPayload<{ include: typeof driveInclude }>;

export type DriveFields = {
  companyId?: string;
  title?: string;
  description?: string | null;
  type?: Prisma.DriveCreateInput['type'];
  mode?: Prisma.DriveCreateInput['mode'];
  location?: string | null;
  eligibility?: Prisma.InputJsonValue;
  registrationOpensAt?: Date | null;
  registrationClosesAt?: Date | null;
  externalTestLink?: string | null;
};

// institutionId is stamped by the tenant client on every create.
const owned = <T>(data: T) => data as T & { institutionId: string };

/** Replaces a drive's job profiles and rounds; the last round is the final one. */
async function replaceChildren(
  tx: Tx,
  driveId: string,
  jobProfiles: JobProfileInput[] | undefined,
  rounds: RoundInput[] | undefined,
) {
  if (jobProfiles) {
    await tx.jobProfile.deleteMany({ where: { driveId } });
    await tx.jobProfile.createMany({
      data: jobProfiles.map((p) =>
        owned({
          driveId,
          title: p.title,
          ctcPaise: p.ctcPaise ?? null,
          stipendPaise: p.stipendPaise ?? null,
          openings: p.openings ?? null,
        }),
      ),
    });
  }
  if (rounds) {
    await tx.round.deleteMany({ where: { driveId } });
    await tx.round.createMany({
      data: rounds.map((r, i) =>
        owned({
          driveId,
          sequence: i + 1,
          name: r.name,
          type: r.type,
          scheduledAt: r.scheduledAt ? new Date(r.scheduledAt) : null,
          venue: r.venue ?? null,
          isFinal: i === rounds.length - 1,
        }),
      ),
    });
  }
}

/** All drive access; the tenant client scopes it and hides removed drives. */
export function createDrivesRepository(db: TenantPrisma) {
  const find = (id: string, tx: Tx = db) =>
    tx.drive.findFirst({ where: { id }, include: driveInclude });

  return {
    find: (id: string) => find(id),

    /** A role with its drive's status, dates, rules and every role's CTC. */
    jobProfileWithDrive: (id: string) =>
      db.jobProfile.findFirst({
        where: { id, drive: { deletedAt: null } },
        include: {
          drive: {
            select: {
              id: true,
              status: true,
              registrationClosesAt: true,
              eligibility: true,
              jobProfiles: { select: { ctcPaise: true } },
            },
          },
        },
      }),

    /** A drive's status and its rounds in order. */
    driveWithRounds: (id: string) =>
      db.drive.findFirst({
        where: { id },
        select: {
          id: true,
          status: true,
          rounds: {
            orderBy: { sequence: 'asc' },
            select: { id: true, sequence: true, name: true, isFinal: true },
          },
        },
      }),

    /** The rounds of several drives, in order. */
    roundsOf: (driveIds: string[]) =>
      db.round.findMany({
        where: { driveId: { in: driveIds } },
        orderBy: { sequence: 'asc' },
        select: { id: true, driveId: true, sequence: true, name: true, isFinal: true },
      }),

    /** The drive a round belongs to. */
    roundDrive: (roundId: string) =>
      db.round.findFirst({
        where: { id: roundId, drive: { deletedAt: null } },
        select: { driveId: true },
      }),

    /** Roles with their drive and company, for listing applications. */
    jobProfileSummaries: (ids: string[]) =>
      db.jobProfile.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          title: true,
          ctcPaise: true,
          stipendPaise: true,
          drive: {
            select: {
              id: true,
              title: true,
              status: true,
              registrationClosesAt: true,
              company: { select: { id: true, name: true } },
            },
          },
        },
      }),

    /** Drives students can see, with what their pages show; one drive when `id` is given. */
    live: (id?: string) =>
      db.drive.findMany({
        where: { status: { in: ['PUBLISHED', 'REGISTRATION_OPEN'] }, ...(id ? { id } : {}) },
        include: {
          company: { select: { id: true, name: true } },
          jobProfiles: { orderBy: { createdAt: 'asc' } },
          rounds: { orderBy: { sequence: 'asc' } },
        },
        take: 200,
      }),

    /** Registration dates and rounds in [from, to), for drives that are not cancelled. */
    async calendar(from: Date, to: Date) {
      const range = { gte: from, lt: to };
      const live = { status: { not: 'CANCELLED' as const } };
      const [drives, rounds] = await Promise.all([
        db.drive.findMany({
          where: {
            ...live,
            OR: [{ registrationOpensAt: range }, { registrationClosesAt: range }],
          },
          select: {
            id: true,
            title: true,
            status: true,
            registrationOpensAt: true,
            registrationClosesAt: true,
            company: { select: { name: true } },
          },
        }),
        db.round.findMany({
          // Nested filters are not scoped by the tenant client: deletedAt is checked here.
          where: { scheduledAt: range, drive: { ...live, deletedAt: null } },
          select: {
            name: true,
            scheduledAt: true,
            drive: {
              select: { id: true, title: true, status: true, company: { select: { name: true } } },
            },
          },
        }),
      ]);
      return { drives, rounds };
    },

    list: ({ status, companyId, cursor, limit }: DriveQuery) =>
      db.drive.findMany({
        where: { status, companyId },
        include: {
          company: { select: { id: true, name: true } },
          jobProfiles: { select: { ctcPaise: true } },
        },
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),

    create: (
      data: DriveFields & { companyId: string; title: string; createdById: string },
      children: { jobProfiles: JobProfileInput[]; rounds: RoundInput[] },
      audit: (id: string) => AuditRow,
    ) =>
      db.$transaction(async (tx) => {
        const row = await tx.drive.create({
          data: data as Prisma.DriveUncheckedCreateInput,
        });
        await replaceChildren(tx, row.id, children.jobProfiles, children.rounds);
        await tx.auditLog.create({ data: audit(row.id) });
        return (await find(row.id, tx)) as DriveRow;
      }),

    /**
     * Applies the change only while the drive is still in `status`; null when it is not (or it
     * does not exist), so a change never lands on a drive that moved on meanwhile.
     */
    update: (
      id: string,
      status: DriveStatus,
      data: DriveFields,
      children: { jobProfiles?: JobProfileInput[]; rounds?: RoundInput[] },
      audit: (before: DriveRow) => AuditRow,
    ) =>
      db.$transaction(async (tx) => {
        const before = await find(id, tx);
        const { count } = await tx.drive.updateMany({ where: { id, status }, data });
        if (!before || count === 0) return null;
        await replaceChildren(tx, id, children.jobProfiles, children.rounds);
        await tx.auditLog.create({ data: audit(before) });
        return await find(id, tx);
      }),

    /** Soft-deletes a draft; false when it is not a draft here. */
    removeDraft: (id: string, audit: (before: unknown) => AuditRow) =>
      db.$transaction(async (tx) => {
        const before = await tx.drive.findFirst({ where: { id } });
        const { count } = await tx.drive.updateMany({
          where: { id, status: 'DRAFT' },
          data: { deletedAt: new Date() },
        });
        if (!before || count === 0) return false;
        await tx.auditLog.create({ data: audit(before) });
        return true;
      }),

    /**
     * Moves the drive from `from` to `to` with its history row (and an audit row for people);
     * null when the drive is no longer in `from`.
     */
    transition: (
      id: string,
      from: DriveStatus,
      to: DriveStatus,
      event: string,
      actorId: string | null,
      audit?: (before: unknown) => AuditRow,
      outbox: OutboxEventInput[] = [],
    ) =>
      db.$transaction(async (tx) => {
        const before = await tx.drive.findFirst({ where: { id } });
        const { count } = await tx.drive.updateMany({
          where: { id, status: from },
          data: { status: to },
        });
        if (!before || count === 0) return null;
        await tx.driveEvent.create({
          data: owned({ driveId: id, event, fromStatus: from, toStatus: to, actorId }),
        });
        if (audit) await tx.auditLog.create({ data: audit(before) });
        await addOutbox(tx, outbox);
        return await find(id, tx);
      }),
  };
}

/** Whether students may apply to (or withdraw from) the drive right now. */
export const isOpenForApplications = async (client: Tx, driveId: string, now: Date) =>
  (await client.drive.count({
    where: { id: driveId, status: 'REGISTRATION_OPEN', registrationClosesAt: { gt: now } },
  })) === 1;

export type DrivesRepository = ReturnType<typeof createDrivesRepository>;
