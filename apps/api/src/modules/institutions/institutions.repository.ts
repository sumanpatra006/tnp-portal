import { Prisma, type PrismaClient } from '@tnp/db';
import { TRIAL_PLAN_CODE } from '@tnp/shared';

type AuditRow = Prisma.AuditLogUncheckedCreateInput;

/**
 * Sign-up creates a tenant, so there is no tenant to scope to yet: this takes the unscoped client
 * and touches only the new institution's own rows.
 */
export function createInstitutionsRepository(db: PrismaClient) {
  return {
    slugTaken: async (slug: string) => (await db.institution.count({ where: { slug } })) > 0,

    /**
     * Creates the institution, its first admin and the audit row together. Returns null when the
     * slug was taken by a concurrent sign-up.
     */
    async createWithAdmin(
      institution: { name: string; slug: string; trialEndsAt: Date },
      admin: { name: string; email: string; passwordHash: string; consentAt: Date },
      audit: (ids: { institutionId: string; userId: string }) => AuditRow,
    ) {
      try {
        return await db.$transaction(async (tx) => {
          // With the default placement policy, which the setup wizard lets the admin change.
          const created = await tx.institution.create({
            data: {
              ...institution,
              policy: { create: {} },
              subscription: {
                create: {
                  status: 'TRIALING',
                  trialEndsAt: institution.trialEndsAt,
                  plan: { connect: { code: TRIAL_PLAN_CODE } },
                },
              },
            },
          });
          const user = await tx.user.create({
            data: { ...admin, institutionId: created.id, role: 'COLLEGE_ADMIN', status: 'ACTIVE' },
            select: { id: true, email: true },
          });
          await tx.auditLog.create({ data: audit({ institutionId: created.id, userId: user.id }) });
          return { institution: created, user };
        });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          return null;
        }
        throw err;
      }
    },
  };
}

export type InstitutionsRepository = ReturnType<typeof createInstitutionsRepository>;
