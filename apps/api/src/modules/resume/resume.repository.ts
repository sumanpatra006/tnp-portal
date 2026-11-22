import type { Prisma, TenantPrisma } from '@tnp/db';

/** All ResumeFile access; the tenant client scopes it. */
export function createResumeRepository(db: TenantPrisma) {
  return {
    /** The file for this exact data, created as PENDING the first time. */
    findOrCreate: (studentId: string, dataHash: string, data: Prisma.InputJsonValue) =>
      db.resumeFile.upsert({
        where: { studentId_dataHash: { studentId, dataHash } },
        update: {},
        create: { studentId, dataHash, data } as Prisma.ResumeFileUncheckedCreateInput,
      }),

    /** A failed render goes back to PENDING for another try. */
    retry: (id: string) => db.resumeFile.update({ where: { id }, data: { status: 'PENDING' } }),

    find: (id: string) => db.resumeFile.findFirst({ where: { id } }),
  };
}
