import type { Prisma, TenantPrisma, UserStatus } from '@tnp/db';
import type { InviteStaffInput, StaffRole } from '@tnp/shared';

type Audit = { action: string; before?: Prisma.InputJsonValue; after?: Prisma.InputJsonValue };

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

    createInvited: (input: InviteStaffInput, actorId: string) =>
      db.$transaction(async (tx) => {
        // institutionId is stamped by the tenant client.
        const user = await tx.user.create({
          data: { ...input, status: 'INVITED' },
        });
        await tx.auditLog.create({
          data: {
            actorId,
            action: 'user.invite',
            entityType: 'User',
            entityId: user.id,
            after: { email: user.email, role: user.role },
          },
        });
        return user;
      }),

    update: (
      id: string,
      data: { role?: StaffRole; status?: UserStatus },
      actorId: string,
      audits: Audit[],
    ) =>
      db.$transaction(async (tx) => {
        const user = await tx.user.update({ where: { id }, data });
        for (const audit of audits) {
          await tx.auditLog.create({
            data: {
              ...audit,
              actorId,
              entityType: 'User',
              entityId: id,
            },
          });
        }
        return user;
      }),
  };
}
