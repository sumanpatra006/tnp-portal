import { Redis } from 'ioredis';
import pg from 'pg';

// shortcut: readiness talks to Postgres through pg until Prisma lands (#5); switch to the Prisma client then.
export function createConnections(databaseUrl: string, redisUrl: string) {
  const db = new pg.Pool({ connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 2000 });
  // An idle client losing its server emits 'error'; unhandled, that would crash the process.
  db.on('error', () => {});
  // Fail fast while disconnected instead of queueing commands until Redis returns.
  const redis = new Redis(redisUrl, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
  });
  // Connection errors surface through /ready; without a listener ioredis prints every retry.
  redis.on('error', () => {});

  return {
    checkDb: async () => {
      await db.query('SELECT 1');
    },
    checkRedis: async () => {
      if (redis.status === 'wait') await redis.connect();
      await redis.ping();
    },
    close: async () => {
      await Promise.allSettled([db.end(), redis.quit()]);
    },
  };
}

export type Connections = ReturnType<typeof createConnections>;
