import {
  approveOfferSubmissionSchema,
  driveApplicantsSchema,
  driveApplicationsQuery,
  driveParams,
  exportJobSchema,
  inviteRecruiterSchema,
  offerSubmissionSchema,
  offerSubmissionsQuery,
  recruiterDrivesSchema,
  recruiterDriveSchema,
  recruiterParams,
  recruiterResumeSchema,
  rejectOfferSubmissionSchema,
  roundResultsInputSchema,
  roundResultsResponseSchema,
  setDriveRecruitersSchema,
  submitOfferSchema,
  userSummarySchema,
} from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { RecruitersController } from './recruiters.controller.js';

const security = [{ [cookieAuth.name]: [] }];
const users = json(z.object({ data: z.array(userSummarySchema) }));
const submission = json(z.object({ submission: offerSubmissionSchema }));
const submissions = json(z.object({ data: z.array(offerSubmissionSchema) }));

/** T&P's side: company users, who sees which drive, and reviewing what a company sends. */
const staffPaths: Parameters<typeof registry.registerPath>[0][] = [
  {
    method: 'post',
    path: '/companies/{id}/recruiters',
    summary: 'Invite a company user (emails the same 7-day link staff get)',
    request: { params: recruiterParams, body: json(inviteRecruiterSchema) },
    responses: {
      201: { description: 'Invited', ...json(z.object({ user: userSummarySchema })) },
      ...errors(400, 401, 403, 404, 409),
    },
  },
  {
    method: 'get',
    path: '/companies/{id}/recruiters',
    summary: 'A company’s users',
    request: { params: recruiterParams },
    responses: { 200: { description: 'Users', ...users }, ...errors(401, 403, 404) },
  },
  {
    method: 'get',
    path: '/drives/{id}/recruiters',
    summary: 'The company users who can see this drive',
    request: { params: driveParams },
    responses: { 200: { description: 'Users', ...users }, ...errors(401, 403, 404) },
  },
  {
    method: 'put',
    path: '/drives/{id}/recruiters',
    summary: 'Replace the company users who can see this drive',
    request: { params: driveParams, body: json(setDriveRecruitersSchema) },
    responses: { 200: { description: 'Assigned', ...users }, ...errors(400, 401, 403, 404) },
  },
  {
    method: 'get',
    path: '/offer-submissions',
    summary: 'Offer paperwork companies have sent, newest first',
    request: { query: offerSubmissionsQuery },
    responses: { 200: { description: 'Submissions', ...submissions }, ...errors(400, 401, 403) },
  },
  {
    method: 'post',
    path: '/offer-submissions/{id}/approve',
    summary: 'Issue the offer from a company’s paperwork, with your terms over it',
    request: { params: recruiterParams, body: json(approveOfferSubmissionSchema) },
    responses: {
      200: { description: 'Approved', ...submission },
      ...errors(400, 401, 403, 404, 409),
    },
  },
  {
    method: 'post',
    path: '/offer-submissions/{id}/reject',
    summary: 'Send a company’s paperwork back, with a note',
    request: { params: recruiterParams, body: json(rejectOfferSubmissionSchema) },
    responses: {
      200: { description: 'Rejected', ...submission },
      ...errors(400, 401, 403, 404, 409),
    },
  },
];

/** The company portal: only the drives T&P assigned, and only their applicants. */
const recruiterPaths: Parameters<typeof registry.registerPath>[0][] = [
  {
    method: 'get',
    path: '/recruiter/drives',
    summary: 'The drives you were given',
    responses: {
      200: { description: 'Drives', ...json(recruiterDrivesSchema) },
      ...errors(401, 403),
    },
  },
  {
    method: 'get',
    path: '/recruiter/drives/{id}',
    summary: 'One of your drives, with its roles and rounds',
    request: { params: recruiterParams },
    responses: {
      200: { description: 'Drive', ...json(z.object({ drive: recruiterDriveSchema })) },
      ...errors(401, 403, 404),
    },
  },
  {
    method: 'get',
    path: '/recruiter/drives/{id}/applications',
    summary: 'The drive’s applicants, with where each one stands',
    request: { params: recruiterParams, query: driveApplicationsQuery },
    responses: {
      200: { description: 'Page', ...json(driveApplicantsSchema) },
      ...errors(400, 401, 403, 404),
    },
  },
  {
    method: 'get',
    path: '/recruiter/applications/{id}/resume',
    summary: 'A 10-minute link to the résumé the applicant froze when they applied',
    request: { params: recruiterParams },
    responses: {
      200: { description: 'Link', ...json(recruiterResumeSchema) },
      ...errors(401, 403, 404),
    },
  },
  {
    method: 'post',
    path: '/recruiter/rounds/{id}/results',
    summary: 'Record a round’s results for your drive',
    request: { params: recruiterParams, body: json(roundResultsInputSchema) },
    responses: {
      200: { description: 'Recorded', ...json(roundResultsResponseSchema) },
      ...errors(400, 401, 403, 404, 409),
    },
  },
  {
    method: 'post',
    path: '/recruiter/drives/{id}/resume-zip',
    summary: 'Ask for every applicant’s résumé as one ZIP; the worker builds it',
    request: { params: recruiterParams },
    responses: {
      202: { description: 'Queued', ...json(z.object({ export: exportJobSchema })) },
      ...errors(401, 403, 404),
    },
  },
  {
    method: 'get',
    path: '/recruiter/exports/{id}',
    summary: 'How your ZIP request is getting on',
    request: { params: recruiterParams },
    responses: {
      200: { description: 'Export', ...json(z.object({ export: exportJobSchema })) },
      ...errors(401, 403, 404),
    },
  },
  {
    method: 'get',
    path: '/recruiter/exports/{id}/download',
    summary: 'A 10-minute link to your finished ZIP',
    request: { params: recruiterParams },
    responses: {
      200: { description: 'Link', ...json(z.object({ url: z.string() })) },
      ...errors(401, 403, 404, 409),
    },
  },
  {
    method: 'post',
    path: '/recruiter/applications/{id}/offer',
    summary: 'Send your offer paperwork; nothing in it is required and T&P releases it',
    request: { params: recruiterParams, body: json(submitOfferSchema) },
    responses: {
      201: { description: 'Sent', ...submission },
      ...errors(400, 401, 403, 404, 409),
    },
  },
  {
    method: 'get',
    path: '/recruiter/offer-submissions',
    summary: 'The paperwork you have sent, and what T&P did with it',
    request: { query: offerSubmissionsQuery },
    responses: {
      200: { description: 'Submissions', ...submissions },
      ...errors(400, 401, 403, 404),
    },
  },
];

for (const p of staffPaths) registry.registerPath({ ...p, tags: ['recruiters'], security });
for (const p of recruiterPaths) registry.registerPath({ ...p, tags: ['recruiter'], security });

/** Mounted on /companies, beside the companies router. */
export function companyRecruitersRoutes(c: RecruitersController, authenticate: RequestHandler) {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('drive:manage'));
  const params = validate({ params: recruiterParams });
  router.post(
    '/:id/recruiters',
    validate({ params: recruiterParams, body: inviteRecruiterSchema }),
    c.invite,
  );
  router.get('/:id/recruiters', params, c.listForCompany);
  return router;
}

/** Mounted on /drives, beside the drives router. */
export function driveRecruitersRoutes(c: RecruitersController, authenticate: RequestHandler) {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('drive:manage'));
  router.get('/:id/recruiters', validate({ params: recruiterParams }), c.forDrive);
  router.put(
    '/:id/recruiters',
    validate({ params: recruiterParams, body: setDriveRecruitersSchema }),
    c.setForDrive,
  );
  return router;
}

/** T&P's review queue, mounted at /offer-submissions. */
export function offerSubmissionsRoutes(c: RecruitersController, authenticate: RequestHandler) {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('offer:manage'));
  router.get('/', validate({ query: offerSubmissionsQuery }), c.submissions);
  router.post(
    '/:id/approve',
    validate({ params: recruiterParams, body: approveOfferSubmissionSchema }),
    c.approve,
  );
  router.post(
    '/:id/reject',
    validate({ params: recruiterParams, body: rejectOfferSubmissionSchema }),
    c.reject,
  );
  return router;
}

/** The company portal, mounted at /recruiter. */
export function recruiterRoutes(c: RecruitersController, authenticate: RequestHandler) {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('recruiter:drive'));
  const params = validate({ params: recruiterParams });
  router.get('/drives', c.myDrives);
  router.get('/drives/:id', params, c.myDrive);
  router.get(
    '/drives/:id/applications',
    validate({ params: recruiterParams, query: driveApplicationsQuery }),
    c.applicants,
  );
  router.post('/drives/:id/resume-zip', params, c.requestResumeZip);
  router.get('/applications/:id/resume', params, c.resume);
  router.post(
    '/applications/:id/offer',
    validate({ params: recruiterParams, body: submitOfferSchema }),
    c.submitOffer,
  );
  router.post(
    '/rounds/:id/results',
    validate({ params: recruiterParams, body: roundResultsInputSchema }),
    c.recordResults,
  );
  router.get('/exports/:id', params, c.myExport);
  router.get('/exports/:id/download', params, c.myExportDownload);
  router.get('/offer-submissions', validate({ query: offerSubmissionsQuery }), c.mySubmissions);
  return router;
}
