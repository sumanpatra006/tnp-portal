import type { Prisma, SubscriptionStatus, TenantPrisma } from '@tnp/db';

type AuditRow = Prisma.AuditLogUncheckedCreateInput;

const withUsage = {
  subscription: { include: { plan: true } },
  _count: { select: { users: true, studentAllowlist: true } },
} as const;

/**
 * Platform (super admin) reads and writes across institutions. `db` is the unscoped client that
 * tenantContext gives only to /platform routes.
 */
export function createPlatformRepository(db: TenantPrisma) {
  return {
    institutions: ({ cursor, limit }: { cursor?: string; limit: number }) =>
      db.institution.findMany({
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: withUsage,
      }),

    institution: (id: string) => db.institution.findUnique({ where: { id }, include: withUsage }),

    staff: (institutionId: string) =>
      db.user.findMany({
        where: { institutionId, role: { not: 'STUDENT' } },
        orderBy: [{ role: 'asc' }, { name: 'asc' }],
        take: 100,
        select: { id: true, name: true, email: true, role: true, status: true },
      }),

    plan: (code: string) => db.plan.findUnique({ where: { code } }),

    plans: () =>
      db.plan.findMany({ orderBy: { createdAt: 'asc' }, select: { code: true, name: true } }),

    /** Suspending also ends every session in the college, so nobody stays signed in. */
    setActive: (id: string, isActive: boolean, audit: AuditRow) =>
      db.$transaction(async (tx) => {
        await tx.institution.update({ where: { id }, data: { isActive } });
        if (!isActive) {
          await tx.refreshToken.updateMany({
            where: { user: { institutionId: id }, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
        await tx.auditLog.create({ data: audit });
      }),

    overridePlan: (
      institutionId: string,
      data: { planId: string; status?: SubscriptionStatus },
      audit: (before: unknown) => AuditRow,
    ) =>
      db.$transaction(async (tx) => {
        const before = await tx.subscription.findUnique({ where: { institutionId } });
        if (!before) return null;
        const after = await tx.subscription.update({ where: { institutionId }, data });
        await tx.auditLog.create({ data: audit(before) });
        return after;
      }),
  };
}

export type PlatformRepository = ReturnType<typeof createPlatformRepository>;
