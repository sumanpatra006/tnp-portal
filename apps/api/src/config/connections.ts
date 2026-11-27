import { unscopedPrisma as prisma } from '@tnp/db';
import { Redis } from 'ioredis';
import type { RedisReply } from 'rate-limit-redis';
import { createCache } from './cache.js';

export function createConnections(redisUrl: string) {
  // Fail fast while disconnected instead of queueing commands until Redis returns.
  const redis = new Redis(redisUrl, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
  });
  // Connection errors surface through /ready; without a listener ioredis prints every retry.
  redis.on('error', () => {});

  return {
    /** Rate limiters load their Redis scripts when created, so connect before building the app. */
    connectRedis: () => redis.connect(),
    sendCommand: (command: string, ...args: string[]) =>
      redis.call(command, ...args) as Promise<RedisReply>,
    cache: createCache(redis),
    checkDb: async () => {
      await prisma.$queryRaw`SELECT 1`;
    },
    checkRedis: async () => {
      if (redis.status === 'wait') await redis.connect();
      await redis.ping();
    },
    close: async () => {
      await Promise.allSettled([prisma.$disconnect(), redis.quit()]);
    },
  };
}

export type Connections = ReturnType<typeof createConnections>;
