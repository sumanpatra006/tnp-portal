import type { Prisma, TenantPrisma } from '@tnp/db';

type AuditRow = Prisma.AuditLogUncheckedCreateInput;

/** Which imports a route may see: student lists, or one round's results. */
export type ImportScope =
  { type: 'STUDENT_ALLOWLIST' } | { type: 'ROUND_RESULTS'; roundId: string };

/** Every query goes through the request's tenant client, so it only sees this institution. */
export function createImportsRepository(db: TenantPrisma) {
  return {
    // institutionId is stamped by the tenant client.
    create: (data: { fileKey: string; createdById: string }, scope: ImportScope) =>
      db.importJob.create({
        data: { ...data, ...scope } as Prisma.ImportJobUncheckedCreateInput,
      }),

    findById: (id: string, scope: ImportScope) =>
      db.importJob.findFirst({ where: { id, ...scope } }),

    /** Moves a previewed import to IMPORTING, once. False when it was not PREVIEW_READY. */
    startImport: (id: string, audit: AuditRow) =>
      db.$transaction(async (tx) => {
        const { count } = await tx.importJob.updateMany({
          where: { id, status: 'PREVIEW_READY' },
          data: { status: 'IMPORTING' },
        });
        if (count === 0) return false;
        await tx.auditLog.create({ data: audit });
        return true;
      }),
  };
}

export type ImportsRepository = ReturnType<typeof createImportsRepository>;
