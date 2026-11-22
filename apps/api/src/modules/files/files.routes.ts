import {
  confirmUploadSchema,
  storageKeySchema,
  uploadSchema,
  uploadUrlRequestSchema,
  uploadUrlResponseSchema,
} from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorizeAny } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { FilesController } from './files.controller.js';

const security = [{ [cookieAuth.name]: [] }];
const keyParams = z.object({ key: storageKeySchema });

registry.registerPath({
  method: 'post',
  path: '/files/upload-url',
  tags: ['files'],
  summary: 'A 5-minute pre-signed PUT URL for one PDF, JPG or PNG of at most 5 MB',
  security,
  request: { body: json(uploadUrlRequestSchema) },
  responses: {
    201: { description: 'Upload URL', ...json(uploadUrlResponseSchema) },
    ...errors(400, 401, 403),
  },
});
registry.registerPath({
  method: 'post',
  path: '/files/confirm',
  tags: ['files'],
  summary: 'Queue the checks on an uploaded file (type by its first bytes, image metadata removed)',
  security,
  request: { body: json(confirmUploadSchema) },
  responses: {
    202: { description: 'Queued', ...json(z.object({ upload: uploadSchema })) },
    ...errors(400, 401, 403, 404),
  },
});
registry.registerPath({
  method: 'get',
  path: '/files/{key}/url',
  tags: ['files'],
  summary: 'A 10-minute link to view a checked file (key URL-encoded)',
  security,
  request: { params: keyParams },
  responses: {
    200: {
      description: 'Link',
      ...json(z.object({ url: z.string(), expiresAt: z.iso.datetime() })),
    },
    ...errors(401, 403, 404, 409),
  },
});

export function filesRoutes(c: FilesController, authenticate: RequestHandler): Router {
  const router = Router();
  router.use(authenticate, tenantContext);
  // Who may upload a given purpose is checked by the service (UPLOAD_RULES).
  router.post(
    '/upload-url',
    authorizeAny('profile:self', 'offer:manage'),
    validate({ body: uploadUrlRequestSchema }),
    c.uploadUrl,
  );
  router.post(
    '/confirm',
    authorizeAny('profile:self', 'offer:manage'),
    validate({ body: confirmUploadSchema }),
    c.confirm,
  );
  // Who may read a given file depends on its purpose; the service checks that.
  router.get(
    '/:key/url',
    authorizeAny('profile:self', 'student:read', 'offer:manage'),
    validate({ params: keyParams }),
    c.viewUrl,
  );
  return router;
}
