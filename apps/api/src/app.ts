import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { csrfProtection } from './middleware/csrf.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { requestId } from './middleware/requestId.js';
import { healthRoutes } from './modules/health/health.routes.js';
import type { HealthChecks } from './modules/health/health.controller.js';
import { apiRoutes } from './routes.js';

export interface AppDeps {
  logger: Logger;
  webOrigin: string;
  isProduction: boolean;
  healthChecks: HealthChecks;
}

export function createApp({ logger, webOrigin, isProduction, healthChecks }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(requestId);
  app.use(pinoHttp({ logger, genReqId: (req) => (req as express.Request).id }));
  app.use(helmet());
  app.use(cors({ origin: webOrigin, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use(healthRoutes(healthChecks));
  app.use('/api/v1', csrfProtection, apiRoutes({ isProduction }));

  app.use(notFound);
  app.use(errorHandler(isProduction));
  return app;
}
