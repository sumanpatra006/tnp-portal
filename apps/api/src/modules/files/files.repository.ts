import type { Prisma, TenantPrisma } from '@tnp/db';

/** Every query goes through the request's tenant client, so it only sees this institution. */
export function createFilesRepository(db: TenantPrisma) {
  return {
    // institutionId is stamped by the tenant client.
    create: (data: Omit<Prisma.UploadUncheckedCreateInput, 'institutionId'>) =>
      db.upload.create({ data: data as Prisma.UploadUncheckedCreateInput }),

    findByKey: (storageKey: string) => db.upload.findUnique({ where: { storageKey } }),
  };
}
