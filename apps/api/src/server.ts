import { createApp } from './app.js';
import { createConnections } from './config/connections.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL, env.NODE_ENV === 'development');
const connections = createConnections(env.DATABASE_URL, env.REDIS_URL);

const app = createApp({
  logger,
  webOrigin: env.WEB_ORIGIN,
  isProduction: env.NODE_ENV === 'production',
  healthChecks: { postgres: connections.checkDb, redis: connections.checkRedis },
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
    void connections.close().then(() => process.exit(0));
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
