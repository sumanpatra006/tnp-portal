import type { Prisma, TenantPrisma, UserStatus } from '@tnp/db';
import type { Role, StaffRole } from '@tnp/shared';

/** Finished audit rows from the audit service, written in the same transaction as the change. */
type AuditRow = Prisma.AuditLogUncheckedCreateInput;

/** Every query goes through the request's tenant client, so it only sees this institution. */
export function createUsersRepository(db: TenantPrisma) {
  return {
    institutionName: async () =>
      (await db.institution.findFirst({ select: { name: true } }))?.name ?? '',

    findById: (id: string) => db.user.findFirst({ where: { id } }),

    findByEmail: (email: string) => db.user.findFirst({ where: { email } }),

    list: ({ cursor, limit }: { cursor?: string; limit: number }) =>
      db.user.findMany({
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),

    /** A company's users, oldest first; recruiters only. */
    recruitersOf: (companyId: string) =>
      db.user.findMany({
        where: { companyId, role: 'RECRUITER' },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),

    byIds: (ids: string[]) => db.user.findMany({ where: { id: { in: ids } } }),

    /** `audit` builds the row once the new user's id is known. */
    createInvited: (
      input: { email: string; name: string; role: Role; companyId?: string },
      audit: (user: { id: string }) => AuditRow,
    ) =>
      db.$transaction(async (tx) => {
        // institutionId is stamped by the tenant client.
        const user = await tx.user.create({
          data: { ...input, status: 'INVITED' },
        });
        await tx.auditLog.create({ data: audit(user) });
        return user;
      }),

    update: (id: string, data: { role?: StaffRole; status?: UserStatus }, audits: AuditRow[]) =>
      db.$transaction(async (tx) => {
        const user = await tx.user.update({ where: { id }, data });
        await tx.auditLog.createMany({ data: audits });
        return user;
      }),
  };
}
