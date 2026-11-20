import {
  cursorPaginationQuery,
  inviteStaffSchema,
  updateUserSchema,
  userIdParams,
  userSummarySchema,
  usersPageSchema,
} from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { UsersController } from './users.controller.js';

const security = [{ [cookieAuth.name]: [] }];
const userBody = z.object({ user: userSummarySchema });

registry.registerPath({
  method: 'post',
  path: '/users/invites',
  tags: ['users'],
  summary: 'Invite a staff member (emails a 7-day link to set a password)',
  security,
  request: { body: json(inviteStaffSchema) },
  responses: { 201: { description: 'Invited', ...json(userBody) }, ...errors(400, 401, 403) },
});
registry.registerPath({
  method: 'get',
  path: '/users',
  tags: ['users'],
  summary: 'Users of your institution, newest first',
  security,
  request: { query: cursorPaginationQuery },
  responses: { 200: { description: 'Page', ...json(usersPageSchema) }, ...errors(400, 401, 403) },
});
registry.registerPath({
  method: 'patch',
  path: '/users/{id}',
  tags: ['users'],
  summary: 'Change a staff role or suspend; never your own. Ends their sessions.',
  security,
  request: { params: userIdParams, body: json(updateUserSchema) },
  responses: { 200: { description: 'Updated', ...json(userBody) }, ...errors(400, 401, 403, 404) },
});

export function usersRoutes(c: UsersController, authenticate: RequestHandler): Router {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('staff:manage'));
  router.post('/invites', validate({ body: inviteStaffSchema }), c.invite);
  router.get('/', validate({ query: cursorPaginationQuery }), c.list);
  router.patch('/:id', validate({ params: userIdParams, body: updateUserSchema }), c.update);
  return router;
}
