import type { RequestHandler } from 'express';
import type { NotificationHub } from '../../config/notificationHub.js';
import { createNotificationsController } from './notifications.controller.js';
import { notificationsRoutes } from './notifications.routes.js';
import { createNotificationsService } from './notifications.service.js';

export const STREAM_HEARTBEAT_MS = 25_000;

export function createNotificationsModule(deps: {
  authenticate: RequestHandler;
  notificationHub: NotificationHub;
  /** How often an idle stream sends a ping; tests shorten it. */
  streamHeartbeatMs?: number | undefined;
}) {
  const service = createNotificationsService();
  return {
    router: notificationsRoutes(
      createNotificationsController(service, {
        hub: deps.notificationHub,
        heartbeatMs: deps.streamHeartbeatMs ?? STREAM_HEARTBEAT_MS,
      }),
      deps.authenticate,
    ),
    service,
  };
}

export type { NotificationsService } from './notifications.service.js';
