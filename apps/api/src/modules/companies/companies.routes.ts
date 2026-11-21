import {
  companyInputSchema,
  companyListItemSchema,
  companyParams,
  companyQuery,
  companySchema,
  companyContactSchema,
  contactInputSchema,
  contactParams,
  updateCompanySchema,
} from '@tnp/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { cookieAuth, errors, json, registry } from '../../config/openapi.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validate } from '../../middleware/validate.js';
import type { CompaniesController } from './companies.controller.js';

const security = [{ [cookieAuth.name]: [] }];
const companyBody = json(z.object({ company: companySchema }));
const contactBody = json(z.object({ contact: companyContactSchema }));

const paths: Parameters<typeof registry.registerPath>[0][] = [
  {
    method: 'get',
    path: '/companies',
    summary: 'The company directory, by name; `q` searches names',
    request: { query: companyQuery },
    responses: {
      200: {
        description: 'Page',
        ...json(
          z.object({ data: z.array(companyListItemSchema), nextCursor: z.string().nullable() }),
        ),
      },
      ...errors(400, 401, 403),
    },
  },
  {
    method: 'post',
    path: '/companies',
    summary: 'Add a company; names are unique in the college, ignoring case',
    request: { body: json(companyInputSchema) },
    responses: { 201: { description: 'Created', ...companyBody }, ...errors(400, 401, 403, 409) },
  },
  {
    method: 'get',
    path: '/companies/{id}',
    summary: 'A company with its contacts',
    request: { params: companyParams },
    responses: { 200: { description: 'Company', ...companyBody }, ...errors(401, 403, 404) },
  },
  {
    method: 'patch',
    path: '/companies/{id}',
    summary: 'Change a company’s details or notes',
    request: { params: companyParams, body: json(updateCompanySchema) },
    responses: {
      200: { description: 'Updated', ...companyBody },
      ...errors(400, 401, 403, 404, 409),
    },
  },
  {
    method: 'delete',
    path: '/companies/{id}',
    summary: 'Remove a company (kept for placement history)',
    request: { params: companyParams },
    responses: { 204: { description: 'Removed' }, ...errors(401, 403, 404) },
  },
  {
    method: 'post',
    path: '/companies/{id}/contacts',
    summary: 'Add a contact; a primary contact replaces the previous one',
    request: { params: companyParams, body: json(contactInputSchema) },
    responses: { 201: { description: 'Created', ...contactBody }, ...errors(400, 401, 403, 404) },
  },
  {
    method: 'put',
    path: '/companies/{id}/contacts/{contactId}',
    summary: 'Replace a contact',
    request: { params: contactParams, body: json(contactInputSchema) },
    responses: { 200: { description: 'Updated', ...contactBody }, ...errors(400, 401, 403, 404) },
  },
  {
    method: 'delete',
    path: '/companies/{id}/contacts/{contactId}',
    summary: 'Delete a contact',
    request: { params: contactParams },
    responses: { 204: { description: 'Deleted' }, ...errors(401, 403, 404) },
  },
];
for (const p of paths) registry.registerPath({ ...p, tags: ['companies'], security });

export function companiesRoutes(c: CompaniesController, authenticate: RequestHandler) {
  const router = Router();
  router.use(authenticate, tenantContext, authorize('drive:manage'));
  router.get('/', validate({ query: companyQuery }), c.list);
  router.post('/', validate({ body: companyInputSchema }), c.create);
  router.get('/:id', validate({ params: companyParams }), c.get);
  router.patch('/:id', validate({ params: companyParams, body: updateCompanySchema }), c.update);
  router.delete('/:id', validate({ params: companyParams }), c.remove);
  router.post(
    '/:id/contacts',
    validate({ params: companyParams, body: contactInputSchema }),
    c.addContact,
  );
  router.put(
    '/:id/contacts/:contactId',
    validate({ params: contactParams, body: contactInputSchema }),
    c.updateContact,
  );
  router.delete('/:id/contacts/:contactId', validate({ params: contactParams }), c.removeContact);
  return router;
}
