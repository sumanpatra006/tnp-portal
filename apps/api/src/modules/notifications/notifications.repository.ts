import type { Prisma } from '@tnp/db';
import type { NotificationsQuery } from '@tnp/shared';
import type { TenantTx } from '../../utils/db.js';

// institutionId is stamped by the tenant client on every create.
const owned = <T>(data: T) => data as T & { institutionId: string };

/** All notification access. A user only ever reads or changes their own rows. */
export function createNotificationsRepository(db: TenantTx) {
  return {
    list: (userId: string, { unread, type, cursor, limit }: NotificationsQuery) =>
      db.notification.findMany({
        where: { userId, ...(unread ? { readAt: null } : {}), ...(type ? { type } : {}) },
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),

    unreadCount: (userId: string) => db.notification.count({ where: { userId, readAt: null } }),

    /** Marks the user's unread notifications read (the given ones, or all of them). */
    async markRead(userId: string, ids: string[] | undefined, at: Date) {
      const where: Prisma.NotificationWhereInput = { userId, readAt: null };
      if (ids) where.id = { in: ids };
      await db.notification.updateMany({ where, data: { readAt: at } });
    },

    preferences: (userId: string) => db.notificationPreference.findMany({ where: { userId } }),

    savePreference: (userId: string, p: { type: string; email: boolean; inApp: boolean }) =>
      db.notificationPreference.upsert({
        where: { userId_type: { userId, type: p.type } },
        create: owned({ userId, ...p }),
        update: { email: p.email, inApp: p.inApp },
      }),
  };
}
