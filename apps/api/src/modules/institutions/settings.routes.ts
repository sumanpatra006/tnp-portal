import {
  createDepartmentSchema,
  departmentIdParams,
  departmentSchema,
  institutionSettingsSchema,
  placementPolicySchema,
  updateDepartmentSchema,
  updateInstitutionSchema,
} from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize, authorizeAny } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { SettingsController } from './settings.controller.js';

const security = [{ [cookieAuth.name]: [] }];
const institutionBody = z.object({ institution: institutionSettingsSchema });
const departmentBody = z.object({ department: departmentSchema });
const policyBody = z.object({ policy: placementPolicySchema });

registry.registerPath({
  method: 'get',
  path: '/institution',
  tags: ['institution'],
  summary: 'Your college’s settings and setup-wizard progress',
  security,
  responses: { 200: { description: 'Settings', ...json(institutionBody) }, ...errors(401, 403) },
});
registry.registerPath({
  method: 'patch',
  path: '/institution',
  tags: ['institution'],
  summary: 'Change the name, time zone, CGPA scale or setup-wizard progress',
  security,
  request: { body: json(updateInstitutionSchema) },
  responses: {
    200: { description: 'Updated', ...json(institutionBody) },
    ...errors(400, 401, 403),
  },
});
registry.registerPath({
  method: 'get',
  path: '/departments',
  tags: ['institution'],
  summary: 'Your college’s departments, active or not',
  security,
  responses: {
    200: { description: 'List', ...json(z.object({ data: z.array(departmentSchema) })) },
    ...errors(401, 403),
  },
});
registry.registerPath({
  method: 'post',
  path: '/departments',
  tags: ['institution'],
  summary: 'Add a department; its code is unique in the college',
  security,
  request: { body: json(createDepartmentSchema) },
  responses: {
    201: { description: 'Created', ...json(departmentBody) },
    ...errors(400, 401, 403, 409),
  },
});
registry.registerPath({
  method: 'patch',
  path: '/departments/{id}',
  tags: ['institution'],
  summary: 'Rename a department, set the degree it awards, or turn it off or on',
  security,
  request: { params: departmentIdParams, body: json(updateDepartmentSchema) },
  responses: {
    200: { description: 'Updated', ...json(departmentBody) },
    ...errors(400, 401, 403, 404),
  },
});
registry.registerPath({
  method: 'get',
  path: '/policy',
  tags: ['institution'],
  summary: 'The placement policy: offer limit, CTC tiers, block after accept',
  security,
  responses: { 200: { description: 'Policy', ...json(policyBody) }, ...errors(401, 403) },
});
registry.registerPath({
  method: 'put',
  path: '/policy',
  tags: ['institution'],
  summary: 'Replace the placement policy',
  security,
  request: { body: json(placementPolicySchema) },
  responses: { 200: { description: 'Updated', ...json(policyBody) }, ...errors(400, 401, 403) },
});

export function settingsRoutes(c: SettingsController, authenticate: RequestHandler) {
  const institution = Router();
  institution.use(authenticate, tenantContext, authorize('institution:manage'));
  institution.get('/', c.institution);
  institution.patch('/', validate({ body: updateInstitutionSchema }), c.updateInstitution);

  const departments = Router();
  departments.use(authenticate, tenantContext);
  // Staff who work with students filter by department, so reading needs only student:read.
  departments.get('/', authorizeAny('department:manage', 'student:read'), c.departments);
  departments.post(
    '/',
    authorize('department:manage'),
    validate({ body: createDepartmentSchema }),
    c.createDepartment,
  );
  departments.patch(
    '/:id',
    authorize('department:manage'),
    validate({ params: departmentIdParams, body: updateDepartmentSchema }),
    c.updateDepartment,
  );

  const policy = Router();
  policy.use(authenticate, tenantContext, authorize('policy:manage'));
  policy.get('/', c.policy);
  policy.put('/', validate({ body: placementPolicySchema }), c.updatePolicy);

  return { institution, departments, policy };
}
