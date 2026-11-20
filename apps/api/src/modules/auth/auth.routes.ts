import {
  acceptInviteSchema,
  confirmEmailSchema,
  inviteDetailsSchema,
  inviteTokenParams,
  forgotPasswordSchema,
  loginResponseSchema,
  loginSchema,
  registerStudentSchema,
  resetPasswordSchema,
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

registry.registerPath({
  method: 'post',
  path: '/auth/verify-email/request',
  tags: ['auth'],
  summary: 'Email the signed-in user a 24-hour verification link',
  security: signedIn,
  responses: { 202: { description: 'Sent, unless already verified' }, ...errors(401, 403, 429) },
});
registry.registerPath({
  method: 'post',
  path: '/auth/verify-email/confirm',
  tags: ['auth'],
  summary: 'Confirm an email address with the token from the link',
  request: { body: json(confirmEmailSchema) },
  responses: { 204: noContent, ...errors(400, 403) },
});
registry.registerPath({
  method: 'post',
  path: '/auth/password/forgot',
  tags: ['auth'],
  summary: 'Email a 30-minute reset link if the account exists (always 202)',
  request: { body: json(forgotPasswordSchema) },
  responses: { 202: { description: 'Accepted' }, ...errors(400, 403, 429) },
});
registry.registerPath({
  method: 'post',
  path: '/auth/password/reset',
  tags: ['auth'],
  summary: 'Set a new password with the token from the link; ends every session',
  request: { body: json(resetPasswordSchema) },
  responses: { 204: noContent, ...errors(400, 403) },
});

registry.registerPath({
  method: 'post',
  path: '/auth/register/student',
  tags: ['auth'],
  summary:
    'Student sign-up against the college allow-list; signs in and emails a verification link',
  description: 'Any mismatch answers REGISTRATION_NOT_ALLOWED. Limited to 5 tries per 15 minutes.',
  request: { body: json(registerStudentSchema) },
  responses: {
    201: { description: 'Registered and signed in', ...json(userResponseSchema) },
    ...errors(400, 403, 429),
  },
});
registry.registerPath({
  method: 'get',
  path: '/auth/invites/{token}',
  tags: ['auth'],
  summary: 'Who an invite is for, to show before the invitee sets a password',
  request: { params: inviteTokenParams },
  responses: { 200: { description: 'Invite', ...json(inviteDetailsSchema) }, ...errors(400) },
});
registry.registerPath({
  method: 'post',
  path: '/auth/invites/{token}/accept',
  tags: ['auth'],
  summary: 'Set the first password (staff policy), activate the account and sign in',
  request: { params: inviteTokenParams, body: json(acceptInviteSchema) },
  responses: {
    200: { description: 'Signed in', ...json(userResponseSchema) },
    ...errors(400, 403),
  },
});

export function authRoutes(
  c: AuthController,
  deps: {
    authenticate: RequestHandler;
    authLimiter: RequestHandler;
    /** Per signed-in user, for requests that send email. */
    userLimiter: RequestHandler;
    isProduction: boolean;
  },
): Router {
  const { authenticate, authLimiter, userLimiter } = deps;
  const router = Router();
  router.get('/csrf', issueCsrfToken(deps.isProduction));
  router.post('/login', authLimiter, validate({ body: loginSchema }), c.login);
  router.post('/refresh', c.refresh);
  router.post('/logout', c.logout);
  router.post('/logout-all', authenticate, c.logoutAll);
  router.get('/me', authenticate, c.me);
  router.post('/verify-email/request', authenticate, userLimiter, c.requestEmailVerification);
  router.post('/verify-email/confirm', validate({ body: confirmEmailSchema }), c.confirmEmail);
  router.post(
    '/password/forgot',
    authLimiter,
    validate({ body: forgotPasswordSchema }),
    c.forgotPassword,
  );
  router.post(
    '/register/student',
    authLimiter,
    validate({ body: registerStudentSchema }),
    c.registerStudent,
  );
  router.get('/invites/:token', validate({ params: inviteTokenParams }), c.inviteDetails);
  router.post(
    '/invites/:token/accept',
    validate({ params: inviteTokenParams, body: acceptInviteSchema }),
    c.acceptInvite,
  );
  router.post('/password/reset', validate({ body: resetPasswordSchema }), c.resetPassword);
  router.get('/sessions', authenticate, c.sessions);
  router.delete(
    '/sessions/:id',
    authenticate,
    validate({ params: sessionIdParams }),
    c.revokeSession,
  );
  return router;
}
