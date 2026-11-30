import type { Prisma } from '@tnp/db';
import type { CursorPaginationQuery } from '@tnp/shared';
import type { TenantTx } from '../../utils/db.js';

// institutionId is stamped by the tenant client on every create.
const owned = <T>(data: T) => data as T & { institutionId: string };

const withDrive = { drive: { select: { title: true } } } satisfies Prisma.ExportJobInclude;

/** All export-job access. */
export function createExportsRepository(db: TenantTx) {
  return {
    create: (data: Omit<Prisma.ExportJobUncheckedCreateInput, 'institutionId'>) =>
      db.exportJob.create({ data: owned(data), include: withDrive }),

    find: (id: string) => db.exportJob.findFirst({ where: { id }, include: withDrive }),

    list: ({ cursor, limit }: CursorPaginationQuery) =>
      db.exportJob.findMany({
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: withDrive,
      }),

    /** Confirms the drive belongs to this college before an export is built for it. */
    driveExists: async (id: string) => (await db.drive.count({ where: { id } })) > 0,

    audit: (row: Prisma.AuditLogUncheckedCreateInput) => db.auditLog.create({ data: row }),
  };
}

export type ExportRow = Prisma.ExportJobGetPayload<{ include: typeof withDrive }>;
