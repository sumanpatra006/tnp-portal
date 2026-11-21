import { QUEUES, type ImportJobPayload } from '@tnp/shared';
import { Queue } from 'bullmq';

export type ImportQueue = {
  /** Adds a job once: a second add with the same `jobId` is ignored while the first is kept. */
  add: (name: string, payload: ImportJobPayload, jobId: string) => Promise<void>;
};

const RETRY = { attempts: 3, backoff: { type: 'exponential', delay: 5_000 } } as const;

export function createImportQueue(redisUrl: string) {
  // BullMQ needs its own connection settings (maxRetriesPerRequest: null), so it gets a URL.
  const { hostname, port, password, username, protocol } = new URL(redisUrl);
  const queue = new Queue(QUEUES.import, {
    connection: {
      host: hostname,
      port: Number(port || 6379),
      username: username || undefined,
      password: password || undefined,
      tls: protocol === 'rediss:' ? {} : undefined,
      maxRetriesPerRequest: null,
    },
  });
  const importQueue: ImportQueue = {
    async add(name, payload, jobId) {
      await queue.add(name, payload, {
        jobId,
        ...RETRY,
        removeOnComplete: { age: 86_400 },
        removeOnFail: { age: 7 * 86_400 },
      });
    },
  };
  return { importQueue, close: () => queue.close() };
}
