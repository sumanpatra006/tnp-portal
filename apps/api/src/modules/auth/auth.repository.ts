import { forTenant, type Prisma, type PrismaClient } from '@tnp/db';

type NewRefreshToken = {
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
  ip: string | null;
  userAgent: string | null;
};
type ReuseAudit = { actorId: string; institutionId: string | null; ip?: string };
type UserKey = { id: string } | { email: string };

/**
 * Sign-in happens before there is a tenant context, so this repository takes the unscoped client
 * for refresh tokens (which have no institutionId), institution slugs and audit rows. Users are
 * always read through the tenant client of the institution named at sign-in, or as the
 * institution-less platform admin.
 */
export function createAuthRepository(db: PrismaClient) {
  const findUser = (institutionId: string | null, where: UserKey) =>
    institutionId
      ? forTenant(institutionId).user.findFirst({ where })
      : db.user.findFirst({ where: { ...where, institutionId: null } });

  return {
    findInstitutionBySlug: (slug: string) =>
      db.institution.findUnique({ where: { slug }, select: { id: true, isActive: true } }),

    findUser,

    updateUser: (
      institutionId: string | null,
      userId: string,
      data: { passwordHash?: string; lastLoginAt?: Date },
    ) =>
      institutionId
        ? forTenant(institutionId).user.update({ where: { id: userId }, data })
        : db.user.update({ where: { id: userId, institutionId: null }, data }),

    audit: (data: Prisma.AuditLogUncheckedCreateInput) => db.auditLog.create({ data }),

    listSessions: (userId: string, now: Date) =>
      db.refreshToken.findMany({
        where: { userId, revokedAt: null, expiresAt: { gt: now } },
        orderBy: { createdAt: 'desc' },
      }),

    /** Ends one of the user's own sessions. False when it is not theirs or already ended. */
    revokeSession: async (userId: string, familyId: string, now: Date) =>
      (
        await db.refreshToken.updateMany({
          where: { familyId, userId, revokedAt: null },
          data: { revokedAt: now },
        })
      ).count > 0,

    async findRefreshToken(tokenHash: string) {
      const token = await db.refreshToken.findUnique({
        where: { tokenHash },
        include: { user: { select: { institutionId: true } } },
      });
      if (!token) return null;
      const { _min } = await db.refreshToken.aggregate({
        where: { familyId: token.familyId },
        _min: { createdAt: true },
      });
      return { ...token, familyStartedAt: _min.createdAt ?? token.createdAt };
    },

    createRefreshToken: (data: NewRefreshToken) => db.refreshToken.create({ data }),

    /** Revokes `oldId` and stores `next` atomically. False when `oldId` was already revoked. */
    replaceRefreshToken: (oldId: string, next: NewRefreshToken, now: Date) =>
      db.$transaction(async (tx) => {
        const { count } = await tx.refreshToken.updateMany({
          where: { id: oldId, revokedAt: null },
          data: { revokedAt: now },
        });
        if (count === 0) return false;
        await tx.refreshToken.create({ data: next });
        return true;
      }),

    revokeFamilyForReuse: (familyId: string, now: Date, audit: ReuseAudit) =>
      db.$transaction([
        db.refreshToken.updateMany({
          where: { familyId, revokedAt: null },
          data: { revokedAt: now },
        }),
        db.auditLog.create({
          data: {
            ...audit,
            action: 'auth.refresh_reuse',
            entityType: 'RefreshTokenFamily',
            entityId: familyId,
          },
        }),
      ]),

    revokeByHash: (tokenHash: string, now: Date) =>
      db.refreshToken.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: now },
      }),

    revokeAllForUser: (userId: string, now: Date) =>
      db.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } }),
  };
}

export type AuthRepository = ReturnType<typeof createAuthRepository>;
