import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type Router } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { redactUrl } from './config/logger.js';
import { openApiDocument } from './config/openapi.js';
import { csrfProtection } from './middleware/csrf.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { requestId } from './middleware/requestId.js';
import { healthRoutes } from './modules/health/health.routes.js';
import type { HealthChecks } from './modules/health/health.controller.js';

export interface AppDeps {
  logger: Logger;
  webOrigin: string;
  isProduction: boolean;
  healthChecks: HealthChecks;
  /** Mounted at /api/v1 behind CSRF protection. */
  api: Router;
  /** Mounted at /api/v1/webhooks before the JSON parser and CSRF: each verifies its own signature. */
  webhooks?: Router;
}

export function createApp({
  logger,
  webOrigin,
  isProduction,
  healthChecks,
  api,
  webhooks,
}: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).id,
      serializers: {
        req: (req: { url: string }) => ({ ...req, url: redactUrl(req.url) }),
      },
    }),
  );
  app.use(helmet());
  app.use(cors({ origin: webOrigin, credentials: true }));
  if (webhooks) app.use('/api/v1/webhooks', webhooks);
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use(healthRoutes(healthChecks));
  if (!isProduction) app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument()));
  app.use('/api/v1', csrfProtection, api);

  app.use(notFound);
  app.use(errorHandler(isProduction));
  return app;
}
