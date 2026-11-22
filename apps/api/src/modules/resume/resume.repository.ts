import { Prisma, type TenantPrisma } from '@tnp/db';

/** All ResumeFile access; the tenant client scopes it. */
export function createResumeRepository(db: TenantPrisma) {
  return {
    /** The file for this exact data, created as PENDING the first time. */
    async findOrCreate(studentId: string, dataHash: string, data: Prisma.InputJsonValue) {
      const where = { studentId_dataHash: { studentId, dataHash } };
      // Read first: usually the file exists, and this is one query where upsert needs a transaction.
      const existing = await db.resumeFile.findUnique({ where });
      if (existing) return existing;
      try {
        return await db.resumeFile.create({
          data: { studentId, dataHash, data } as Prisma.ResumeFileUncheckedCreateInput,
        });
      } catch (err) {
        // Two requests creating the same file at once: the other one won, so use its row.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          return db.resumeFile.findUniqueOrThrow({ where });
        }
        throw err;
      }
    },

    /** A failed render goes back to PENDING for another try. */
    retry: (id: string) => db.resumeFile.update({ where: { id }, data: { status: 'PENDING' } }),

    find: (id: string) => db.resumeFile.findFirst({ where: { id } }),
  };
}
