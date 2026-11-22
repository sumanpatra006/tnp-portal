import {
  academicRecordInputSchema,
  attachDocumentSchema,
  certificationInputSchema,
  experienceInputSchema,
  idSchema,
  projectInputSchema,
  activityInputSchema,
  studentProfileSchema,
  updateProfileSchema,
} from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { StudentsController } from './students.controller.js';

const security = [{ [cookieAuth.name]: [] }];
const params = z.object({ id: idSchema });
const profileBody = json(z.object({ profile: studentProfileSchema }));
const BASE = '/me/profile';

registry.registerPath({
  method: 'get',
  path: BASE,
  tags: ['profile'],
  summary: "The signed-in student's profile, with what it still lacks (`missing`)",
  security,
  responses: { 200: { description: 'Profile', ...profileBody }, ...errors(401, 403, 404) },
});
registry.registerPath({
  method: 'patch',
  path: BASE,
  tags: ['profile'],
  summary: 'Change personal details, links, skills, CGPA and backlogs (some locked once verified)',
  security,
  request: { body: json(updateProfileSchema) },
  responses: { 200: { description: 'Profile', ...profileBody }, ...errors(400, 401, 403, 409) },
});

/** The CRUD sub-resources: POST to add, PUT /{id} to replace, DELETE /{id} to remove. */
const COLLECTIONS = [
  {
    path: 'academics',
    schema: academicRecordInputSchema,
    what: 'an academic result (locked once verified)',
  },
  { path: 'experiences', schema: experienceInputSchema, what: 'an experience' },
  { path: 'projects', schema: projectInputSchema, what: 'a project' },
  { path: 'activities', schema: activityInputSchema, what: 'an activity or achievement' },
  { path: 'certifications', schema: certificationInputSchema, what: 'a certification' },
] as const;

for (const { path, schema, what } of COLLECTIONS) {
  registry.registerPath({
    method: 'post',
    path: `${BASE}/${path}`,
    tags: ['profile'],
    summary: `Add ${what}`,
    security,
    request: { body: json(schema) },
    responses: { 201: { description: 'Profile', ...profileBody }, ...errors(400, 401, 403, 409) },
  });
  registry.registerPath({
    method: 'put',
    path: `${BASE}/${path}/{id}`,
    tags: ['profile'],
    summary: `Replace ${what}`,
    security,
    request: { params, body: json(schema) },
    responses: {
      200: { description: 'Profile', ...profileBody },
      ...errors(400, 401, 403, 404, 409),
    },
  });
  registry.registerPath({
    method: 'delete',
    path: `${BASE}/${path}/{id}`,
    tags: ['profile'],
    summary: `Remove ${what}`,
    security,
    request: { params },
    responses: { 200: { description: 'Profile', ...profileBody }, ...errors(401, 403, 404, 409) },
  });
}
registry.registerPath({
  method: 'post',
  path: `${BASE}/documents`,
  tags: ['profile'],
  summary: 'Attach a checked upload as a document (marksheet, ID card, certificate...)',
  security,
  request: { body: json(attachDocumentSchema) },
  responses: { 201: { description: 'Profile', ...profileBody }, ...errors(400, 401, 403, 409) },
});
registry.registerPath({
  method: 'delete',
  path: `${BASE}/documents/{id}`,
  tags: ['profile'],
  summary: 'Remove a document that is not verified',
  security,
  request: { params },
  responses: { 200: { description: 'Profile', ...profileBody }, ...errors(401, 403, 404, 409) },
});

registry.registerPath({
  method: 'get',
  path: '/students/{id}',
  tags: ['profile'],
  summary: "Staff view of a student's profile",
  security,
  request: { params },
  responses: { 200: { description: 'Profile', ...profileBody }, ...errors(401, 403, 404) },
});

/** Staff routes, mounted at /students. Per-route auth: other routers share this prefix. */
export function staffStudentsRoutes(c: StudentsController, authenticate: RequestHandler): Router {
  const router = Router();
  router.get(
    '/:id',
    authenticate,
    tenantContext,
    authorize('student:read'),
    validate({ params }),
    c.getById,
  );
  return router;
}

export function studentsRoutes(c: StudentsController, authenticate: RequestHandler): Router {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('profile:self'));
  const byId = validate({ params });

  router.get('/', c.get);
  router.patch('/', validate({ body: updateProfileSchema }), c.update);

  router.post('/academics', validate({ body: academicRecordInputSchema }), c.addAcademic);
  router.put(
    '/academics/:id',
    byId,
    validate({ body: academicRecordInputSchema }),
    c.replaceAcademic,
  );
  router.delete('/academics/:id', byId, c.removeAcademic);

  router.post('/documents', validate({ body: attachDocumentSchema }), c.attachDocument);
  router.delete('/documents/:id', byId, c.removeDocument);

  router.post('/experiences', validate({ body: experienceInputSchema }), c.addExperience);
  router.put(
    '/experiences/:id',
    byId,
    validate({ body: experienceInputSchema }),
    c.replaceExperience,
  );
  router.delete('/experiences/:id', byId, c.removeExperience);

  router.post('/projects', validate({ body: projectInputSchema }), c.addProject);
  router.put('/projects/:id', byId, validate({ body: projectInputSchema }), c.replaceProject);
  router.delete('/projects/:id', byId, c.removeProject);

  router.post('/activities', validate({ body: activityInputSchema }), c.addActivity);
  router.put('/activities/:id', byId, validate({ body: activityInputSchema }), c.replaceActivity);
  router.delete('/activities/:id', byId, c.removeActivity);

  router.post('/certifications', validate({ body: certificationInputSchema }), c.addCertification);
  router.put(
    '/certifications/:id',
    byId,
    validate({ body: certificationInputSchema }),
    c.replaceCertification,
  );
  router.delete('/certifications/:id', byId, c.removeCertification);
  return router;
}
