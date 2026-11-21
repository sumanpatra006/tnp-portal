import type { TenantPrisma } from '@tnp/db';
import type {
  CompanyInput,
  CompanyQuery,
  ContactInput,
  Paginated,
  CompanyListItem,
  UpdateCompanyInput,
} from '@tnp/shared';
import { AppError } from '../../utils/AppError.js';
import type { AuditService } from '../audit/index.js';
import { toCompany, toCompanyListItem, toContact } from './companies.dto.js';
import { createCompaniesRepository } from './companies.repository.js';

type Actor = { id: string; institutionId: string | null };

const notFound = () => new AppError('NOT_FOUND', 404, 'Company not found.');
const nameConflict = (name: string, removed: boolean) =>
  new AppError(
    'CONFLICT',
    409,
    removed
      ? `A removed company was called ${name}. Use a different name.`
      : `There is already a company called ${name}.`,
  );

/** The college's company directory and each company's HR contacts. */
export function createCompaniesService({ audit }: { audit: Pick<AuditService, 'record'> }) {
  const record =
    (actor: Actor, action: string, entityType: string, entityId: string) =>
    (before: unknown, after?: unknown) =>
      audit.record({
        institutionId: actor.institutionId,
        actorId: actor.id,
        action,
        entityType,
        entityId,
        before,
        after,
      });

  const checkName = async (db: TenantPrisma, name: string, exceptId?: string) => {
    const taken = await createCompaniesRepository(db).nameTaken(name, exceptId);
    if (taken) throw nameConflict(name, taken.deletedAt !== null);
  };

  return {
    async list(db: TenantPrisma, query: CompanyQuery): Promise<Paginated<CompanyListItem>> {
      const rows = await createCompaniesRepository(db).list(query);
      const page = rows.slice(0, query.limit);
      return {
        data: page.map(toCompanyListItem),
        nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      };
    },

    async get(db: TenantPrisma, id: string) {
      const row = await createCompaniesRepository(db).find(id);
      if (!row) throw notFound();
      return toCompany(row);
    },

    async create(db: TenantPrisma, actor: Actor, input: CompanyInput) {
      await checkName(db, input.name);
      const row = await createCompaniesRepository(db).create(
        { ...input, createdById: actor.id },
        (id) => record(actor, 'company.create', 'Company', id)(undefined, input),
      );
      if (!row) throw nameConflict(input.name, false);
      return toCompany(row);
    },

    async update(db: TenantPrisma, actor: Actor, id: string, input: UpdateCompanyInput) {
      if (input.name) await checkName(db, input.name, id);
      const row = await createCompaniesRepository(db).update(id, input, (before) =>
        record(actor, 'company.update', 'Company', id)(before, input),
      );
      if (row === undefined) throw notFound();
      if (row === null) throw nameConflict(input.name ?? '', false);
      return toCompany(row);
    },

    async remove(db: TenantPrisma, actor: Actor, id: string) {
      const removed = await createCompaniesRepository(db).remove(id, (before) =>
        record(actor, 'company.delete', 'Company', id)(before),
      );
      if (!removed) throw notFound();
    },

    async addContact(db: TenantPrisma, actor: Actor, companyId: string, input: ContactInput) {
      const row = await createCompaniesRepository(db).addContact(companyId, input, (id) =>
        record(actor, 'company_contact.create', 'CompanyContact', id)(undefined, input),
      );
      if (!row) throw notFound();
      return toContact(row);
    },

    async updateContact(
      db: TenantPrisma,
      actor: Actor,
      companyId: string,
      id: string,
      input: ContactInput,
    ) {
      const row = await createCompaniesRepository(db).updateContact(
        companyId,
        id,
        input,
        (before) => record(actor, 'company_contact.update', 'CompanyContact', id)(before, input),
      );
      if (!row) throw new AppError('NOT_FOUND', 404, 'Contact not found.');
      return toContact(row);
    },

    async removeContact(db: TenantPrisma, actor: Actor, companyId: string, id: string) {
      const removed = await createCompaniesRepository(db).removeContact(companyId, id, (before) =>
        record(actor, 'company_contact.delete', 'CompanyContact', id)(before),
      );
      if (!removed) throw new AppError('NOT_FOUND', 404, 'Contact not found.');
    },
  };
}

export type CompaniesService = ReturnType<typeof createCompaniesService>;
