import type {
  CreateDepartmentInput,
  PlacementPolicy,
  UpdateDepartmentInput,
  UpdateInstitutionInput,
} from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { SettingsService } from './settings.service.js';

/** The signed-in user and their tenant client, set by authenticate + tenantContext. */
const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};

export function createSettingsController(service: SettingsService) {
  return {
    institution: (async (req, res) => {
      res.json({ institution: await service.institution(context(req).db) });
    }) satisfies RequestHandler,

    updateInstitution: (async (req, res) => {
      const { actor, db } = context(req);
      const input = req.body as UpdateInstitutionInput;
      res.json({ institution: await service.updateInstitution(db, actor, input) });
    }) satisfies RequestHandler,

    departments: (async (req, res) => {
      res.json({ data: await service.departments(context(req).db) });
    }) satisfies RequestHandler,

    createDepartment: (async (req, res) => {
      const { actor, db } = context(req);
      const input = req.body as CreateDepartmentInput;
      res.status(201).json({ department: await service.createDepartment(db, actor, input) });
    }) satisfies RequestHandler,

    updateDepartment: (async (req, res) => {
      const { actor, db } = context(req);
      const input = req.body as UpdateDepartmentInput;
      res.json({
        department: await service.updateDepartment(db, actor, String(req.params.id), input),
      });
    }) satisfies RequestHandler,

    policy: (async (req, res) => {
      res.json({ policy: await service.policy(context(req).db) });
    }) satisfies RequestHandler,

    updatePolicy: (async (req, res) => {
      const { actor, db } = context(req);
      res.json({ policy: await service.updatePolicy(db, actor, req.body as PlacementPolicy) });
    }) satisfies RequestHandler,
  };
}

export type SettingsController = ReturnType<typeof createSettingsController>;
