import type { TenantPrisma } from '@tnp/db';
import {
  DEFAULT_CHANNELS,
  NOTIFICATION_TYPES,
  type MarkReadInput,
  type NotificationListDto,
  type NotificationPreferenceDto,
  type NotificationsQuery,
  type UpdatePreferencesInput,
} from '@tnp/shared';
import { toNotification } from './notifications.dto.js';
import { createNotificationsRepository } from './notifications.repository.js';

type Actor = { id: string };

/** A user's own notifications and the channels they chose for each type. */
export function createNotificationsService(deps: { now?: () => Date } = {}) {
  const now = deps.now ?? (() => new Date());
  const repo = createNotificationsRepository;

  const preferences = async (
    db: TenantPrisma,
    actor: Actor,
  ): Promise<NotificationPreferenceDto[]> => {
    const saved = new Map((await repo(db).preferences(actor.id)).map((p) => [p.type, p]));
    return NOTIFICATION_TYPES.map((type) => {
      const row = saved.get(type);
      return { type, ...(row ? { email: row.email, inApp: row.inApp } : DEFAULT_CHANNELS[type]) };
    });
  };

  return {
    async list(
      db: TenantPrisma,
      actor: Actor,
      query: NotificationsQuery,
    ): Promise<NotificationListDto> {
      const [rows, unreadCount] = await Promise.all([
        repo(db).list(actor.id, query),
        repo(db).unreadCount(actor.id),
      ]);
      const page = rows.slice(0, query.limit);
      return {
        data: page.map(toNotification),
        nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
        unreadCount,
      };
    },

    async markRead(db: TenantPrisma, actor: Actor, { ids }: MarkReadInput) {
      await repo(db).markRead(actor.id, ids, now());
      return { unreadCount: await repo(db).unreadCount(actor.id) };
    },

    preferences,

    async savePreferences(db: TenantPrisma, actor: Actor, input: UpdatePreferencesInput) {
      await db.$transaction(async (tx) => {
        for (const p of input.preferences) await repo(tx).savePreference(actor.id, p);
      });
      return preferences(db, actor);
    },
  };
}

export type NotificationsService = ReturnType<typeof createNotificationsService>;
