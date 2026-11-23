import type { RequestHandler } from 'express';
import { createNotificationsController } from './notifications.controller.js';
import { notificationsRoutes } from './notifications.routes.js';
import { createNotificationsService } from './notifications.service.js';

export function createNotificationsModule(deps: { authenticate: RequestHandler }) {
  const service = createNotificationsService();
  return {
    router: notificationsRoutes(createNotificationsController(service), deps.authenticate),
    service,
  };
}

export type { NotificationsService } from './notifications.service.js';
