import type { CompanyInput, CompanyQuery, ContactInput, UpdateCompanyInput } from '@tnp/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/AppError.js';
import type { CompaniesService } from './companies.service.js';

const context = (req: Request) => {
  if (!req.user || !req.db) throw new AppError('UNAUTHENTICATED', 401, 'Sign in to continue.');
  return { actor: req.user, db: req.db };
};

export function createCompaniesController(service: CompaniesService) {
  return {
    list: (async (req, res) => {
      res.json(await service.list(context(req).db, req.query as unknown as CompanyQuery));
    }) satisfies RequestHandler,

    get: (async (req, res) => {
      res.json({ company: await service.get(context(req).db, String(req.params.id)) });
    }) satisfies RequestHandler,

    create: (async (req, res) => {
      const { actor, db } = context(req);
      res.status(201).json({ company: await service.create(db, actor, req.body as CompanyInput) });
    }) satisfies RequestHandler,

    update: (async (req, res) => {
      const { actor, db } = context(req);
      const input = req.body as UpdateCompanyInput;
      res.json({ company: await service.update(db, actor, String(req.params.id), input) });
    }) satisfies RequestHandler,

    remove: (async (req, res) => {
      const { actor, db } = context(req);
      await service.remove(db, actor, String(req.params.id));
      res.status(204).end();
    }) satisfies RequestHandler,

    addContact: (async (req, res) => {
      const { actor, db } = context(req);
      const contact = await service.addContact(
        db,
        actor,
        String(req.params.id),
        req.body as ContactInput,
      );
      res.status(201).json({ contact });
    }) satisfies RequestHandler,

    updateContact: (async (req, res) => {
      const { actor, db } = context(req);
      const contact = await service.updateContact(
        db,
        actor,
        String(req.params.id),
        String(req.params.contactId),
        req.body as ContactInput,
      );
      res.json({ contact });
    }) satisfies RequestHandler,

    removeContact: (async (req, res) => {
      const { actor, db } = context(req);
      await service.removeContact(db, actor, String(req.params.id), String(req.params.contactId));
      res.status(204).end();
    }) satisfies RequestHandler,
  };
}

export type CompaniesController = ReturnType<typeof createCompaniesController>;
