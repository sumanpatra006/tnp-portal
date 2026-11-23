import {
  announcementSchema,
  announcementsQuerySchema,
  createAnnouncementSchema,
  idSchema,
  myAnnouncementSchema,
  updateAnnouncementSchema,
} from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { AnnouncementsController } from './announcements.controller.js';

const security = [{ [cookieAuth.name]: [] }];
const params = z.object({ id: idSchema });
const one = json(z.object({ announcement: announcementSchema }));

const paths: Parameters<typeof registry.registerPath>[0][] = [
  {
    method: 'post',
    path: '/announcements',
    summary:
      'Post an announcement to an audience (departments, graduation years); students are told in the app, and by email if asked',
    request: { body: json(createAnnouncementSchema) },
    responses: {
      201: {
        description: 'Posted; `recipients` is how many students it reaches',
        ...json(z.object({ announcement: announcementSchema, recipients: z.int() })),
      },
      ...errors(400, 401, 403),
    },
  },
  {
    method: 'get',
    path: '/announcements',
    summary: 'All announcements, newest first, expired ones included',
    request: { query: announcementsQuerySchema },
    responses: {
      200: {
        description: 'Announcements',
        ...json(z.object({ data: z.array(announcementSchema), nextCursor: z.string().nullable() })),
      },
      ...errors(400, 401, 403),
    },
  },
  {
    method: 'get',
    path: '/announcements/{id}',
    summary: 'One announcement',
    request: { params },
    responses: { 200: { description: 'Announcement', ...one }, ...errors(401, 403, 404) },
  },
  {
    method: 'patch',
    path: '/announcements/{id}',
    summary: 'Change the wording, audience or expiry (students already told are not told again)',
    request: { params, body: json(updateAnnouncementSchema) },
    responses: { 200: { description: 'Changed', ...one }, ...errors(400, 401, 403, 404) },
  },
  {
    method: 'delete',
    path: '/announcements/{id}',
    summary: 'Delete an announcement',
    request: { params },
    responses: { 204: { description: 'Deleted' }, ...errors(401, 403, 404) },
  },
  {
    method: 'get',
    path: '/me/announcements',
    summary: 'The current announcements meant for the signed-in student, newest first',
    responses: {
      200: {
        description: 'Announcements',
        ...json(z.object({ data: z.array(myAnnouncementSchema) })),
      },
      ...errors(401, 403, 404),
    },
  },
];
for (const p of paths) registry.registerPath({ ...p, tags: ['announcements'], security });

/** T&P's side, mounted at /announcements; needs email:send. */
export function announcementsRoutes(c: AnnouncementsController, authenticate: RequestHandler) {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('email:send'));
  router.post('/', validate({ body: createAnnouncementSchema }), c.create);
  router.get('/', validate({ query: announcementsQuerySchema }), c.list);
  router.get('/:id', validate({ params }), c.get);
  router.patch('/:id', validate({ params, body: updateAnnouncementSchema }), c.update);
  router.delete('/:id', validate({ params }), c.remove);
  return router;
}

/** The student's own announcements, mounted at /me/announcements. */
export function myAnnouncementsRoutes(c: AnnouncementsController, authenticate: RequestHandler) {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('profile:self'));
  router.get('/', c.mine);
  return router;
}
