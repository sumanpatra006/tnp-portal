import { createApp } from './app.js';
import { createConnections } from './config/connections.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { createMailer } from './config/mailer.js';
import { createNotificationHub } from './config/notificationHub.js';
import { createQueues } from './config/queue.js';
import { createRazorpay } from './config/razorpay.js';
import { createStorage } from './config/storage.js';
import { createTurnstile } from './config/turnstile.js';
import { apiRoutes } from './routes.js';

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL, env.NODE_ENV === 'development');
const isProduction = env.NODE_ENV === 'production';
const connections = createConnections(env.REDIS_URL);
await connections.connectRedis();
const queues = createQueues(env.REDIS_URL);
const notificationHub = createNotificationHub(env.REDIS_URL, logger);

const app = createApp({
  logger,
  webOrigin: env.WEB_ORIGIN,
  isProduction,
  healthChecks: { postgres: connections.checkDb, redis: connections.checkRedis },
  ...apiRoutes({
    isProduction,
    sendCommand: connections.sendCommand,
    cache: connections.cache,
    mailer: createMailer(queues.emailQueue, logger),
    emailQueue: queues.emailQueue,
    notificationHub,
    resendWebhookSecret: env.RESEND_WEBHOOK_SECRET,
    turnstile: createTurnstile(env.TURNSTILE_SECRET),
    salesNotifyEmail: env.SALES_NOTIFY_EMAIL,
    webOrigin: env.WEB_ORIGIN,
    totpEncryptionKey: env.TOTP_ENCRYPTION_KEY,
    storage: createStorage({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      bucket: env.S3_BUCKET,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
    }),
    importQueue: queues.importQueue,
    exportQueue: queues.exportQueue,
    billingQueue: queues.billingQueue,
    fileQueue: queues.fileQueue,
    driveQueue: queues.driveQueue,
    resumeQueue: queues.resumeQueue,
    razorpay: createRazorpay(env),
    logger,
    jwt: {
      privateKey: env.JWT_PRIVATE_KEY,
      publicKey: env.JWT_PUBLIC_KEY,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    },
  }),
});

const server = app.listen(env.PORT, () =>
  logger.info(`API listening on http://localhost:${env.PORT}`),
);

let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  const force = setTimeout(() => {
    logger.error('forced exit after 10s');
    process.exit(1);
  }, 10_000);
  force.unref();
  server.close(() => {
    void Promise.allSettled([connections.close(), queues.close(), notificationHub.close()]).then(
      () => process.exit(0),
    );
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
