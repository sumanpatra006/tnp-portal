import type { Prisma } from '@tnp/db';
import type { AnnouncementsQuery } from '@tnp/shared';
import type { TenantTx } from '../../utils/db.js';

// institutionId is stamped by the tenant client on every create.
const owned = <T>(data: T) => data as T & { institutionId: string };

const newestFirst = [
  { publishedAt: 'desc' },
  { id: 'desc' },
] satisfies Prisma.AnnouncementOrderByWithRelationInput[];

/** All announcement access. */
export function createAnnouncementsRepository(db: TenantTx) {
  return {
    create: (data: Omit<Prisma.AnnouncementUncheckedCreateInput, 'institutionId'>) =>
      db.announcement.create({ data: owned(data) }),

    find: (id: string) => db.announcement.findFirst({ where: { id } }),

    list: ({ cursor, limit }: AnnouncementsQuery) =>
      db.announcement.findMany({
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: newestFirst,
      }),

    /** Not yet expired, newest first. An audience is checked by the caller. */
    current: (now: Date) =>
      db.announcement.findMany({
        where: { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        orderBy: newestFirst,
        take: 100,
      }),

    update: (id: string, data: Prisma.AnnouncementUncheckedUpdateManyInput) =>
      db.announcement.updateMany({ where: { id }, data }),

    remove: (id: string) => db.announcement.deleteMany({ where: { id } }),

    audit: (row: Prisma.AuditLogUncheckedCreateInput) => db.auditLog.create({ data: row }),
  };
}
