import type { PrismaClient } from '@tnp/db';

type NewRefreshToken = {
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
};
type ReuseAudit = { actorId: string; institutionId: string | null; ip?: string };

/**
 * Refresh tokens are looked up by hash before the tenant is known and have no institutionId,
 * so this repository takes the unscoped client. It must never read tenant-owned tables.
 */
export function createAuthRepository(db: PrismaClient) {
  return {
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
