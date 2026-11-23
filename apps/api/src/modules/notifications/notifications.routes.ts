import {
  markReadSchema,
  notificationListSchema,
  notificationPreferenceSchema,
  notificationsQuerySchema,
  updatePreferencesSchema,
} from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { NotificationsController } from './notifications.controller.js';

const security = [{ [cookieAuth.name]: [] }];
const preferencesBody = json(z.object({ data: z.array(notificationPreferenceSchema) }));

const paths: Parameters<typeof registry.registerPath>[0][] = [
  {
    method: 'get',
    path: '/me/notifications/stream',
    summary:
      'Server-sent events: a notification event for each new notification, a comment every 25 s to keep the connection open. It ends after 10 minutes; the client reconnects.',
    responses: {
      200: {
        description: 'An event stream',
        content: { 'text/event-stream': { schema: z.string() } },
      },
      ...errors(401, 403),
    },
  },
  {
    method: 'get',
    path: '/me/notifications',
    summary: 'The signed-in user’s notifications, newest first, with the unread count',
    request: { query: notificationsQuerySchema },
    responses: {
      200: { description: 'Notifications', ...json(notificationListSchema) },
      ...errors(400, 401, 403),
    },
  },
  {
    method: 'post',
    path: '/me/notifications/read',
    summary: 'Mark some (or, with no ids, all) notifications read',
    request: { body: json(markReadSchema) },
    responses: {
      200: { description: 'Marked', ...json(z.object({ unreadCount: z.int() })) },
      ...errors(400, 401, 403),
    },
  },
  {
    method: 'get',
    path: '/me/notification-preferences',
    summary: 'Which channels each notification type uses for this user',
    responses: { 200: { description: 'Preferences', ...preferencesBody }, ...errors(401, 403) },
  },
  {
    method: 'put',
    path: '/me/notification-preferences',
    summary: 'Choose the channels for some notification types',
    request: { body: json(updatePreferencesSchema) },
    responses: { 200: { description: 'Saved', ...preferencesBody }, ...errors(400, 401, 403) },
  },
];
for (const p of paths) registry.registerPath({ ...p, tags: ['notifications'], security });

/** Mounted at /me: each user's own notifications and preferences. */
export function notificationsRoutes(c: NotificationsController, authenticate: RequestHandler) {
  const router = Router();
  // Per route, not router.use: this router sits at /me beside others and must not catch their 404s.
  const own = [authenticate, tenantContext, authorize('notification:self')];
  router.get('/notifications/stream', own, c.stream);
  router.get('/notifications', own, validate({ query: notificationsQuerySchema }), c.list);
  router.post('/notifications/read', own, validate({ body: markReadSchema }), c.markRead);
  router.get('/notification-preferences', own, c.preferences);
  router.put(
    '/notification-preferences',
    own,
    validate({ body: updatePreferencesSchema }),
    c.savePreferences,
  );
  return router;
}
