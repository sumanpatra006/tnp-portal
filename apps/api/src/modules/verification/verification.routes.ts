import {
  bulkVerifyResultSchema,
  bulkVerifySchema,
  changeRequestQueueItemSchema,
  changeRequestQueueQuery,
  changeRequestSchema,
  createChangeRequestSchema,
  DOC_STATUSES,
  idSchema,
  rejectDocumentSchema,
  requestChangesSchema,
  reviewChangeRequestSchema,
  VERIFICATION_STATUSES,
  verificationQueueItemSchema,
  verificationQueueQuery,
} from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { VerificationController } from './verification.controller.js';

const security = [{ [cookieAuth.name]: [] }];
const params = z.object({ id: idSchema });
const docParams = z.object({ id: idSchema, docId: idSchema });
const statusBody = json(
  z.object({ id: z.string(), verificationStatus: z.enum(VERIFICATION_STATUSES) }),
);
const page = <T extends z.ZodType>(item: T) =>
  json(z.object({ data: z.array(item), nextCursor: z.string().nullable() }));

const paths: Parameters<typeof registry.registerPath>[0][] = [
  {
    method: 'post',
    path: '/me/profile/submit',
    summary: 'Submit (or resubmit) the complete profile for verification',
    responses: {
      200: {
        description: 'Submitted',
        ...json(z.object({ verificationStatus: z.enum(VERIFICATION_STATUSES) })),
      },
      ...errors(401, 403, 404, 409),
    },
  },
  {
    method: 'post',
    path: '/me/change-requests',
    summary: 'Ask T&P to change locked fields of a verified profile',
    request: { body: json(createChangeRequestSchema) },
    responses: {
      201: { description: 'Created', ...json(z.object({ changeRequest: changeRequestSchema })) },
      ...errors(400, 401, 403, 409),
    },
  },
  {
    method: 'get',
    path: '/verification/queue',
    summary: 'Profiles by status (default SUBMITTED), oldest submission first',
    request: { query: verificationQueueQuery },
    responses: {
      200: { description: 'Page', ...page(verificationQueueItemSchema) },
      ...errors(400, 401, 403),
    },
  },
  {
    method: 'get',
    path: '/verification/change-requests',
    summary: 'Change requests by status (default PENDING), oldest first',
    request: { query: changeRequestQueueQuery },
    responses: {
      200: { description: 'Page', ...page(changeRequestQueueItemSchema) },
      ...errors(400, 401, 403),
    },
  },
  {
    method: 'post',
    path: '/students/{id}/verify',
    summary: 'Verify a submitted, complete profile and its pending documents',
    request: { params },
    responses: { 200: { description: 'Verified', ...statusBody }, ...errors(401, 403, 404, 409) },
  },
  {
    method: 'post',
    path: '/students/verify/bulk',
    summary: 'Verify many profiles; those that cannot be are listed with the reason',
    request: { body: json(bulkVerifySchema) },
    responses: {
      200: { description: 'Result', ...json(bulkVerifyResultSchema) },
      ...errors(400, 401, 403),
    },
  },
  {
    method: 'post',
    path: '/students/{id}/request-changes',
    summary: 'Send a submitted profile back to the student with a comment',
    request: { params, body: json(requestChangesSchema) },
    responses: {
      200: { description: 'Sent back', ...statusBody },
      ...errors(400, 401, 403, 404, 409),
    },
  },
  {
    method: 'post',
    path: '/students/{id}/documents/{docId}/verify',
    summary: 'Verify a pending document',
    request: { params: docParams },
    responses: {
      200: {
        description: 'Verified',
        ...json(z.object({ id: z.string(), status: z.enum(DOC_STATUSES) })),
      },
      ...errors(401, 403, 404, 409),
    },
  },
  {
    method: 'post',
    path: '/students/{id}/documents/{docId}/reject',
    summary: 'Reject a pending document with the reason the student will see',
    request: { params: docParams, body: json(rejectDocumentSchema) },
    responses: {
      200: {
        description: 'Rejected',
        ...json(z.object({ id: z.string(), status: z.enum(DOC_STATUSES) })),
      },
      ...errors(400, 401, 403, 404, 409),
    },
  },
  {
    method: 'post',
    path: '/change-requests/{id}/approve',
    summary: 'Apply a change request; the profile goes back to SUBMITTED for checking',
    request: { params, body: json(reviewChangeRequestSchema) },
    responses: { 200: { description: 'Approved' }, ...errors(400, 401, 403, 404, 409) },
  },
  {
    method: 'post',
    path: '/change-requests/{id}/reject',
    summary: 'Turn down a change request',
    request: { params, body: json(reviewChangeRequestSchema) },
    responses: { 200: { description: 'Rejected' }, ...errors(400, 401, 403, 404, 409) },
  },
];
for (const p of paths) registry.registerPath({ ...p, tags: ['verification'], security });

/** Mounted at the API root: its paths span /me, /verification, /students and /change-requests. */
export function verificationRoutes(
  c: VerificationController,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  const student = [authenticate, tenantContext, authorize('profile:self')];
  const staff = [authenticate, tenantContext, authorize('student:verify')];

  router.post('/me/profile/submit', ...student, c.submit);
  router.post(
    '/me/change-requests',
    ...student,
    validate({ body: createChangeRequestSchema }),
    c.requestChange,
  );

  router.get('/verification/queue', ...staff, validate({ query: verificationQueueQuery }), c.queue);
  router.get(
    '/verification/change-requests',
    ...staff,
    validate({ query: changeRequestQueueQuery }),
    c.changeRequests,
  );
  router.post(
    '/students/verify/bulk',
    ...staff,
    validate({ body: bulkVerifySchema }),
    c.bulkVerify,
  );
  router.post('/students/:id/verify', ...staff, validate({ params }), c.verify);
  router.post(
    '/students/:id/request-changes',
    ...staff,
    validate({ params, body: requestChangesSchema }),
    c.requestChanges,
  );
  router.post(
    '/students/:id/documents/:docId/verify',
    ...staff,
    validate({ params: docParams }),
    c.verifyDocument,
  );
  router.post(
    '/students/:id/documents/:docId/reject',
    ...staff,
    validate({ params: docParams, body: rejectDocumentSchema }),
    c.rejectDocument,
  );
  router.post(
    '/change-requests/:id/approve',
    ...staff,
    validate({ params, body: reviewChangeRequestSchema }),
    c.approveChangeRequest,
  );
  router.post(
    '/change-requests/:id/reject',
    ...staff,
    validate({ params, body: reviewChangeRequestSchema }),
    c.rejectChangeRequest,
  );
  return router;
}
