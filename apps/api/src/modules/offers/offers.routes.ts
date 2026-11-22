import { idSchema, issueOfferSchema, myOfferSchema, offerSchema } from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { OffersController } from './offers.controller.js';

const security = [{ [cookieAuth.name]: [] }];
const params = z.object({ id: idSchema });
const offerBody = json(z.object({ offer: offerSchema }));
const myOfferBody = json(z.object({ offer: myOfferSchema }));

const paths: Parameters<typeof registry.registerPath>[0][] = [
  {
    method: 'post',
    path: '/applications/{id}/offer',
    summary: 'Make a selected applicant an offer, with an accept-by time',
    request: { params, body: json(issueOfferSchema) },
    responses: { 201: { description: 'Issued', ...offerBody }, ...errors(400, 401, 403, 404, 409) },
  },
  {
    method: 'post',
    path: '/offers/{id}/revoke',
    summary: 'Withdraw an offer the student has not answered',
    request: { params },
    responses: { 200: { description: 'Revoked', ...offerBody }, ...errors(401, 403, 404, 409) },
  },
  {
    method: 'get',
    path: '/drives/{id}/offers',
    summary: 'The offers made to a drive’s applicants',
    request: { params },
    responses: {
      200: { description: 'Offers', ...json(z.object({ data: z.array(offerSchema) })) },
      ...errors(401, 403),
    },
  },
  {
    method: 'get',
    path: '/me/offers',
    summary: 'The student’s offers, newest first',
    responses: {
      200: { description: 'Offers', ...json(z.object({ data: z.array(myOfferSchema) })) },
      ...errors(401, 403, 404),
    },
  },
  {
    method: 'get',
    path: '/me/offers/{id}',
    summary: 'One offer, with a link to its letter and what accepting it would do',
    request: { params },
    responses: { 200: { description: 'Offer', ...myOfferBody }, ...errors(401, 403, 404) },
  },
  {
    method: 'post',
    path: '/me/offers/{id}/accept',
    summary:
      'Accept before the accept-by time; the placement policy applies (other applications may be withdrawn)',
    request: { params },
    responses: { 200: { description: 'Accepted', ...myOfferBody }, ...errors(401, 403, 404, 409) },
  },
  {
    method: 'post',
    path: '/me/offers/{id}/decline',
    summary: 'Decline before the accept-by time',
    request: { params },
    responses: { 200: { description: 'Declined', ...myOfferBody }, ...errors(401, 403, 404, 409) },
  },
];
for (const p of paths) registry.registerPath({ ...p, tags: ['offers'], security });

/** Staff routes need offer:manage; mounted at the API root. */
export function offersRoutes(c: OffersController, authenticate: RequestHandler) {
  const router = Router();
  const staff = [authenticate, tenantContext, authorize('offer:manage')];
  const byId = validate({ params });
  router.post(
    '/applications/:id/offer',
    staff,
    validate({ params, body: issueOfferSchema }),
    c.issue,
  );
  router.post('/offers/:id/revoke', staff, byId, c.revoke);
  router.get('/drives/:id/offers', staff, byId, c.forDrive);
  return router;
}

/** The student's own offers, mounted at /me/offers. */
export function myOffersRoutes(c: OffersController, authenticate: RequestHandler) {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('application:self'));
  const byId = validate({ params });
  router.get('/', c.mine);
  router.get('/:id', byId, c.one);
  router.post('/:id/accept', byId, c.accept);
  router.post('/:id/decline', byId, c.decline);
  return router;
}
