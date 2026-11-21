import { Prisma, type TenantPrisma } from '@tnp/db';
import type { CompanyQuery, ContactInput } from '@tnp/shared';

type AuditRow = Prisma.AuditLogUncheckedCreateInput;
type CompanyData = {
  name?: string;
  industry?: string | null;
  website?: string | null;
  description?: string | null;
  notes?: string | null;
};

const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

const contactOrder = [{ isPrimary: 'desc' as const }, { name: 'asc' as const }];

/** Null instead of a unique-name violation; the service turns it into a CONFLICT. */
async function orConflict<T>(write: () => Promise<T>): Promise<T | null> {
  try {
    return await write();
  } catch (err) {
    if (isUniqueViolation(err)) return null;
    throw err;
  }
}

/** All company and contact access; the tenant client scopes it and hides removed companies. */
export function createCompaniesRepository(db: TenantPrisma) {
  return {
    list: ({ q, cursor, limit }: CompanyQuery) =>
      db.company.findMany({
        where: q ? { name: { contains: q, mode: 'insensitive' } } : {},
        include: {
          contacts: { orderBy: contactOrder, take: 1 },
          _count: { select: { contacts: true } },
        },
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),

    find: (id: string) =>
      db.company.findFirst({ where: { id }, include: { contacts: { orderBy: contactOrder } } }),

    /**
     * Another company here with this name in any case. `deletedAt: undefined` lifts the tenant
     * client's soft-delete filter: removed companies keep their name in the unique index.
     */
    nameTaken: (name: string, exceptId?: string) =>
      db.company.findFirst({
        where: {
          name: { equals: name, mode: 'insensitive' },
          deletedAt: undefined,
          ...(exceptId ? { id: { not: exceptId } } : {}),
        },
        select: { id: true, deletedAt: true },
      }),

    create: (
      data: CompanyData & { name: string; createdById: string },
      audit: (id: string) => AuditRow,
    ) =>
      orConflict(() =>
        db.$transaction(async (tx) => {
          // institutionId is stamped by the tenant client.
          const row = await tx.company.create({
            data: data as Prisma.CompanyUncheckedCreateInput,
            include: { contacts: true },
          });
          await tx.auditLog.create({ data: audit(row.id) });
          return row;
        }),
      ),

    /** Undefined for no such company; null when the new name is taken. */
    update: (id: string, data: CompanyData, audit: (before: unknown) => AuditRow) =>
      orConflict(() =>
        db.$transaction(async (tx) => {
          const before = await tx.company.findFirst({ where: { id } });
          if (!before) return undefined;
          const after = await tx.company.update({
            where: { id },
            data,
            include: { contacts: { orderBy: contactOrder } },
          });
          await tx.auditLog.create({ data: audit(before) });
          return after;
        }),
      ),

    /** Soft delete; false when there is no such company. */
    remove: (id: string, audit: (before: unknown) => AuditRow) =>
      db.$transaction(async (tx) => {
        const before = await tx.company.findFirst({ where: { id } });
        if (!before) return false;
        await tx.company.update({ where: { id }, data: { deletedAt: new Date() } });
        await tx.auditLog.create({ data: audit(before) });
        return true;
      }),

    /** Null when the company does not exist here. */
    addContact: (companyId: string, data: ContactInput, audit: (id: string) => AuditRow) =>
      db.$transaction(async (tx) => {
        if (!(await tx.company.findFirst({ where: { id: companyId }, select: { id: true } })))
          return null;
        if (data.isPrimary) {
          await tx.companyContact.updateMany({ where: { companyId }, data: { isPrimary: false } });
        }
        const row = await tx.companyContact.create({
          data: { ...data, companyId } as Prisma.CompanyContactUncheckedCreateInput,
        });
        await tx.auditLog.create({ data: audit(row.id) });
        return row;
      }),

    /** Null when the contact is not on this (existing) company. */
    updateContact: (
      companyId: string,
      id: string,
      data: ContactInput,
      audit: (before: unknown) => AuditRow,
    ) =>
      db.$transaction(async (tx) => {
        const before = await tx.companyContact.findFirst({
          where: { id, companyId, company: { deletedAt: null } },
        });
        if (!before) return null;
        if (data.isPrimary) {
          await tx.companyContact.updateMany({
            where: { companyId, id: { not: id } },
            data: { isPrimary: false },
          });
        }
        const after = await tx.companyContact.update({ where: { id }, data });
        await tx.auditLog.create({ data: audit(before) });
        return after;
      }),

    removeContact: (companyId: string, id: string, audit: (before: unknown) => AuditRow) =>
      db.$transaction(async (tx) => {
        const before = await tx.companyContact.findFirst({
          where: { id, companyId, company: { deletedAt: null } },
        });
        if (!before) return false;
        await tx.companyContact.delete({ where: { id } });
        await tx.auditLog.create({ data: audit(before) });
        return true;
      }),
  };
}

export type CompaniesRepository = ReturnType<typeof createCompaniesRepository>;
