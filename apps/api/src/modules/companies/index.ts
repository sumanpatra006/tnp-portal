import type { RequestHandler } from 'express';
import type { AuditService } from '../audit/index.js';
import { createCompaniesController } from './companies.controller.js';
import { companiesRoutes } from './companies.routes.js';
import { createCompaniesService } from './companies.service.js';

export type { CompaniesService } from './companies.service.js';

export function createCompaniesModule(deps: { audit: AuditService; authenticate: RequestHandler }) {
  const service = createCompaniesService({ audit: deps.audit });
  return {
    router: companiesRoutes(createCompaniesController(service), deps.authenticate),
    service,
  };
}
