import {
  createdShareLinkSchema,
  createShareLinkSchema,
  driveParams,
  publicShareSchema,
  shareLinkChildParams,
  shareLinkListSchema,
  shareLinkSchema,
  shareTokenParams,
} from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { ShareLinksController } from './share-links.controller.js';

const security = [{ [cookieAuth.name]: [] }];

for (const path of [
  {
    method: 'post' as const,
    path: '/drives/{id}/share-links',
    summary: 'Make a read-only public link to the drive; the token is returned only here',
    request: { params: driveParams, body: json(createShareLinkSchema) },
    responses: {
      201: { description: 'Created', ...json(createdShareLinkSchema) },
      ...errors(400, 401, 403, 404),
    },
  },
  {
    method: 'get' as const,
    path: '/drives/{id}/share-links',
    summary: 'The drive’s share links, newest first, without their tokens',
    request: { params: driveParams },
    responses: {
      200: { description: 'Links', ...json(shareLinkListSchema) },
      ...errors(401, 403, 404),
    },
  },
  {
    method: 'post' as const,
    path: '/drives/{id}/share-links/{linkId}/revoke',
    summary: 'Stop a share link working, for good',
    request: { params: shareLinkChildParams },
    responses: {
      200: { description: 'Revoked', ...json(z.object({ shareLink: shareLinkSchema })) },
      ...errors(401, 403, 404),
    },
  },
]) {
  registry.registerPath({ ...path, tags: ['share-links'], security });
}

registry.registerPath({
  method: 'get',
  path: '/public/share/{token}',
  tags: ['public'],
  summary: 'A drive’s live progress for a share-link holder, with the masked fields left out',
  request: { params: shareTokenParams },
  responses: {
    200: { description: 'Drive progress', ...json(publicShareSchema) },
    ...errors(400, 404, 429),
  },
});

/** Mounted on /drives, beside the drives router: T&P's own share-link management. */
export function shareLinksRoutes(c: ShareLinksController, authenticate: RequestHandler): Router {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('sharelink:manage'));
  router.post(
    '/:id/share-links',
    validate({ params: driveParams, body: createShareLinkSchema }),
    c.create,
  );
  router.get('/:id/share-links', validate({ params: driveParams }), c.list);
  router.post(
    '/:id/share-links/:linkId/revoke',
    validate({ params: shareLinkChildParams }),
    c.revoke,
  );
  return router;
}

/** Public: no sign-in, so the rate limit runs first and counts refused requests too. */
export function publicShareRoutes(c: ShareLinksController, limiter: RequestHandler): Router {
  const router = Router();
  router.get('/:token', limiter, validate({ params: shareTokenParams }), c.view);
  return router;
}
