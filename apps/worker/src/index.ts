import { BILLING_JOB_NAMES, OFFER_JOB_NAMES, QUEUES } from '@tnp/shared';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import { loadEnv } from './env.js';
import { createSender } from './mailer.js';
import { createBillingProcessor } from './processors/billing.js';
import { createDriveProcessor } from './processors/drive.js';
import {
  createEmailProcessor,
  createEmailQueue,
  createNotificationEmailer,
} from './processors/email.js';
import { createExportProcessor } from './processors/export.js';
import { createOffersProcessor, EXPIRE_EVERY_MS } from './processors/offers.js';
import { createNotificationPublisher } from './processors/notify-stream.js';
import { createOutboxPoller } from './processors/outbox.js';
import { createPdfProcessor } from './processors/pdf.js';
import { createImportProcessor } from './processors/import.js';
import { createStorage } from './storage.js';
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

const storage = createStorage({
  endpoint: env.S3_ENDPOINT,
  region: env.S3_REGION,
  bucket: env.S3_BUCKET,
  accessKeyId: env.S3_ACCESS_KEY_ID,
  secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
});

const billingQueue = new Queue(QUEUES.billing, { connection });
// Hourly, so a grace period ends within an hour of its last day.
await billingQueue.upsertJobScheduler(
  'dunning',
  { every: 60 * 60_000 },
  { name: BILLING_JOB_NAMES.dunning },
);
const offersQueue = new Queue(QUEUES.offers, { connection });
await offersQueue.upsertJobScheduler(
  OFFER_JOB_NAMES.expire,
  { every: EXPIRE_EVERY_MS },
  { name: OFFER_JOB_NAMES.expire },
);
const emailQueue = new Queue(QUEUES.email, { connection });
const email = createEmailQueue(emailQueue);
const sender = createSender(env.SMTP_URL, env.MAIL_FROM);

const workers = [
  new Worker(QUEUES.system, createSystemProcessor(logger), { connection }),
  new Worker(QUEUES.import, createImportProcessor({ storage, logger }), { connection }),
  new Worker(QUEUES.export, createExportProcessor({ storage, logger }), { connection }),
  new Worker(QUEUES.pdf, createPdfProcessor({ storage, logger }), { connection }),
  new Worker(QUEUES.drive, createDriveProcessor({ logger }), { connection }),
  new Worker(QUEUES.offers, createOffersProcessor({ logger }), { connection }),
  new Worker(QUEUES.billing, createBillingProcessor({ email, logger, webOrigin: env.WEB_ORIGIN }), {
    connection,
  }),
  new Worker(QUEUES.email, createEmailProcessor({ sender, logger }), { connection }),
];
for (const worker of workers) {
  worker.on('failed', (job, err) => logger.error({ jobId: job?.id, err }, 'job failed'));
  worker.on('error', (err) => logger.error({ err }, 'worker error'));
}
const publishToStreams = createNotificationPublisher({ redis: connection, logger });
const emailNotifications = createNotificationEmailer({
  queue: email,
  webOrigin: env.WEB_ORIGIN,
  logger,
});
const outbox = createOutboxPoller({
  logger,
  afterCommit: async (deliveries) => {
    await Promise.all([publishToStreams(deliveries), emailNotifications(deliveries)]);
  },
});
outbox.start();
logger.info('worker started');

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  await Promise.all([outbox.stop(), ...workers.map((w) => w.close())]);
  await Promise.all([
    systemQueue.close(),
    billingQueue.close(),
    offersQueue.close(),
    emailQueue.close(),
  ]);
  await connection.quit();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
