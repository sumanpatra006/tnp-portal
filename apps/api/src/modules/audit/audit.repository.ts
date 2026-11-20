import type { Prisma, TenantPrisma } from '@tnp/db';

export type AuditFilters = {
  cursor?: string;
  limit: number;
  entityType?: string;
  actorId?: string;
  from?: Date;
  to?: Date;
};

/** Append-only: rows are created and listed, never updated or deleted. */
export function createAuditRepository(db: TenantPrisma) {
  return {
    create: (data: Prisma.AuditLogUncheckedCreateInput) => db.auditLog.create({ data }),

    list: ({ cursor, limit, entityType, actorId, from, to }: AuditFilters) =>
      db.auditLog.findMany({
        where: {
          entityType,
          actorId,
          ...(from || to ? { createdAt: { gte: from, lt: to } } : {}),
        },
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
  };
}
