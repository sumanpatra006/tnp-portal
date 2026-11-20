import {
  loginResponseSchema,
  loginSchema,
  sessionIdParams,
  sessionsResponseSchema,
  userResponseSchema,
} from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { issueCsrfToken } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import type { AuthController } from './auth.controller.js';

const signedIn = [{ [cookieAuth.name]: [] }];
const noContent = { description: 'Done' };

registry.registerPath({
  method: 'get',
  path: '/auth/csrf',
  tags: ['auth'],
  summary: 'Get a CSRF token (also set as the csrf_token cookie)',
  responses: { 200: { description: 'Token', ...json(z.object({ csrfToken: z.string() })) } },
});
registry.registerPath({
  method: 'post',
  path: '/auth/login',
  tags: ['auth'],
  summary: 'Sign in; sets the access and refresh cookies, or asks for the second factor',
  description: 'Every failure answers INVALID_CREDENTIALS. Limited to 5 tries per 15 minutes.',
  request: { body: json(loginSchema) },
  responses: {
    200: { description: 'Signed in, or a 2FA challenge', ...json(loginResponseSchema) },
    ...errors(400, 401, 403, 429),
  },
});
registry.registerPath({
  method: 'post',
  path: '/auth/refresh',
  tags: ['auth'],
  summary: 'Rotate the refresh cookie and issue a new access cookie',
  responses: {
    200: { description: 'Refreshed', ...json(userResponseSchema) },
    ...errors(401, 403),
  },
});
registry.registerPath({
  method: 'post',
  path: '/auth/logout',
  tags: ['auth'],
  summary: 'End this session',
  responses: { 204: noContent, ...errors(403) },
});
registry.registerPath({
  method: 'post',
  path: '/auth/logout-all',
  tags: ['auth'],
  summary: 'End every session of the signed-in user',
  security: signedIn,
  responses: { 204: noContent, ...errors(401, 403) },
});
registry.registerPath({
  method: 'get',
  path: '/auth/me',
  tags: ['auth'],
  summary: 'The signed-in user',
  security: signedIn,
  responses: { 200: { description: 'User', ...json(userResponseSchema) }, ...errors(401) },
});
registry.registerPath({
  method: 'get',
  path: '/auth/sessions',
  tags: ['auth'],
  summary: 'Active sessions of the signed-in user',
  security: signedIn,
  responses: { 200: { description: 'Sessions', ...json(sessionsResponseSchema) }, ...errors(401) },
});
registry.registerPath({
  method: 'delete',
  path: '/auth/sessions/{id}',
  tags: ['auth'],
  summary: 'End one of your sessions',
  security: signedIn,
  request: { params: sessionIdParams },
  responses: { 204: noContent, ...errors(400, 401, 403, 404) },
});

export function authRoutes(
  c: AuthController,
  deps: { authenticate: RequestHandler; authLimiter: RequestHandler; isProduction: boolean },
): Router {
  const { authenticate, authLimiter } = deps;
  const router = Router();
  router.get('/csrf', issueCsrfToken(deps.isProduction));
  router.post('/login', authLimiter, validate({ body: loginSchema }), c.login);
  router.post('/refresh', c.refresh);
  router.post('/logout', c.logout);
  router.post('/logout-all', authenticate, c.logoutAll);
  router.get('/me', authenticate, c.me);
  router.get('/sessions', authenticate, c.sessions);
  router.delete(
    '/sessions/:id',
    authenticate,
    validate({ params: sessionIdParams }),
    c.revokeSession,
  );
  return router;
}
