import { QUEUES } from '@tnp/shared';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import { loadEnv } from './env.js';
import {
  createSystemProcessor,
  HEARTBEAT_EVERY_MS,
  HEARTBEAT_SCHEDULER_ID,
} from './processors/system.js';

const env = loadEnv();
const logger = pino({
  level: env.LOG_LEVEL,
  ...(env.NODE_ENV === 'development'
    ? { transport: { target: 'pino-pretty', options: { singleLine: true } } }
    : {}),
});

// BullMQ requires maxRetriesPerRequest: null on its connections.
const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });

const systemQueue = new Queue(QUEUES.system, { connection });
// Upserting by a fixed id keeps exactly one schedule across restarts.
await systemQueue.upsertJobScheduler(
  HEARTBEAT_SCHEDULER_ID,
  { every: HEARTBEAT_EVERY_MS },
  { name: 'heartbeat' },
);

const worker = new Worker(QUEUES.system, createSystemProcessor(logger), { connection });
worker.on('failed', (job, err) => logger.error({ jobId: job?.id, err }, 'job failed'));
worker.on('error', (err) => logger.error({ err }, 'worker error'));
logger.info('worker started');

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  await worker.close();
  await systemQueue.close();
  await connection.quit();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
