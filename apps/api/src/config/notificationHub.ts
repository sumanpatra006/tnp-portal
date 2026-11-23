import { Redis } from 'ioredis';
import type { Logger } from 'pino';

/** The Redis channel the worker publishes a user's new notifications to. */
export const notifyChannel = (userId: string) => `notify:${userId}`;

/** Delivers a user's new notifications (as JSON) to the streams open on this API instance. */
export type NotificationHub = {
  /** Listens until the returned function is called. */
  subscribe: (userId: string, listener: (json: string) => void) => () => void;
  close: () => Promise<void>;
};

/**
 * One Redis subscriber per API instance, shared by all its streams: a channel is subscribed
 * while at least one stream of that user is open here.
 */
export function createNotificationHub(redisUrl: string, logger: Logger): NotificationHub {
  // A connection in subscriber mode can run no other commands, so it is its own.
  const subscriber = new Redis(redisUrl);
  subscriber.on('error', (err: Error) => logger.warn({ err }, 'notification hub redis error'));
  const listeners = new Map<string, Set<(json: string) => void>>();
  subscriber.on('message', (channel: string, message: string) => {
    for (const listener of listeners.get(channel) ?? []) listener(message);
  });

  return {
    subscribe(userId, listener) {
      const channel = notifyChannel(userId);
      let set = listeners.get(channel);
      if (!set) {
        set = new Set();
        listeners.set(channel, set);
        void subscriber.subscribe(channel).catch((err: unknown) => {
          logger.warn({ err }, 'notification hub could not subscribe');
        });
      }
      set.add(listener);
      return () => {
        set.delete(listener);
        if (set.size === 0) {
          listeners.delete(channel);
          void subscriber.unsubscribe(channel).catch(() => {});
        }
      };
    },
    close: async () => {
      await subscriber.quit().catch(() => {});
    },
  };
}
