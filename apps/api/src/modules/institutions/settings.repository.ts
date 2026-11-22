import { Prisma, type TenantPrisma } from '@tnp/db';
import type { PlacementPolicy } from '@tnp/shared';

type AuditRow = Prisma.AuditLogUncheckedCreateInput;

const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

/** Every query goes through the request's tenant client, so it only sees this institution. */
export function createSettingsRepository(db: TenantPrisma) {
  return {
    institution: () => db.institution.findFirst(),

    updateInstitution: (
      id: string,
      data: Prisma.InstitutionUpdateInput,
      audit: (before: unknown) => AuditRow,
    ) =>
      db.$transaction(async (tx) => {
        const before = await tx.institution.findFirstOrThrow();
        const after = await tx.institution.update({ where: { id }, data });
        await tx.auditLog.create({ data: audit(before) });
        return after;
      }),

    departments: () => db.department.findMany({ orderBy: { code: 'asc' } }),

    /** Null when the college already has a department with this code. */
    async createDepartment(
      data: { code: string; name: string; degreeName?: string | null },
      audit: (id: string) => AuditRow,
    ) {
      try {
        return await db.$transaction(async (tx) => {
          // institutionId is stamped by the tenant client.
          const created = await tx.department.create({
            data: data as Prisma.DepartmentUncheckedCreateInput,
          });
          await tx.auditLog.create({ data: audit(created.id) });
          return created;
        });
      } catch (err) {
        if (isUniqueViolation(err)) return null;
        throw err;
      }
    },

    /** Null when there is no such department here. */
    updateDepartment: (
      id: string,
      data: { name?: string; degreeName?: string | null; isActive?: boolean },
      audit: (before: unknown) => AuditRow,
    ) =>
      db.$transaction(async (tx) => {
        const before = await tx.department.findFirst({ where: { id } });
        if (!before) return null;
        const after = await tx.department.update({ where: { id }, data });
        await tx.auditLog.create({ data: audit(before) });
        return after;
      }),

    policy: () => db.placementPolicy.findFirst(),

    updatePolicy: (data: PlacementPolicy, audit: (before: unknown) => AuditRow) =>
      db.$transaction(async (tx) => {
        const before = await tx.placementPolicy.findFirstOrThrow();
        const after = await tx.placementPolicy.update({ where: { id: before.id }, data });
        await tx.auditLog.create({ data: audit(before) });
        return after;
      }),
  };
}

export type SettingsRepository = ReturnType<typeof createSettingsRepository>;
