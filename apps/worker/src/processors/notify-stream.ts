import type { NotificationDto } from '@tnp/shared';
import type { Logger } from 'pino';
import type { Delivery } from './outbox.js';

type Publisher = { publish: (channel: string, message: string) => Promise<unknown> };

/** The Redis channel a user's open streams listen to (the API's hub subscribes to it). */
export const notifyChannel = (userId: string) => `notify:${userId}`;

/**
 * After the outbox stores notifications: publishes each to its user's channel, so the API
 * instances holding that user's streams can send it on within moments. Best effort: a stream
 * that misses one catches up on its next list request.
 */
export function createNotificationPublisher(deps: { redis: Publisher; logger: Logger }) {
  return async (deliveries: Delivery[]) => {
    for (const d of deliveries) {
      if (!d.notificationId || !d.createdAt) continue;
      const notification: NotificationDto = {
        id: d.notificationId,
        type: d.type,
        title: d.title,
        body: d.body,
        link: d.link,
        readAt: null,
        createdAt: d.createdAt.toISOString(),
      };
      await deps.redis
        .publish(notifyChannel(d.userId), JSON.stringify(notification))
        .catch((err: unknown) => {
          deps.logger.warn({ err, notificationId: d.notificationId }, 'notification not published');
        });
    }
  };
}
