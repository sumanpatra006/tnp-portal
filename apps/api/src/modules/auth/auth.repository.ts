import { forTenant, type Prisma, type PrismaClient, type VerificationTokenType } from '@tnp/db';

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

  // Marks the token used; false when it was used already (or concurrently).
  const consume = async (tx: Prisma.TransactionClient, tokenId: string, now: Date) =>
    (
      await tx.verificationToken.updateMany({
        where: { id: tokenId, usedAt: null },
        data: { usedAt: now },
      })
    ).count > 0;

  return {
    /**
     * The user an email belongs to at the named institution (none named: the platform admin).
     * `institutionId` is undefined when the slug is unknown or the institution is inactive.
     */
    async findUserForSignIn(slug: string | undefined, email: string) {
      let institutionId: string | null | undefined = null;
      if (slug) {
        const found = await db.institution.findUnique({
          where: { slug },
          select: { id: true, isActive: true },
        });
        institutionId = found?.isActive ? found.id : undefined;
      }
      const user = institutionId === undefined ? null : await findUser(institutionId, { email });
      return { institutionId, user };
    },

    findUser,

    /** Stores a new single-use token and retires the user's earlier unused ones of that type. */
    issueVerificationToken: (data: {
      userId: string;
      type: VerificationTokenType;
      tokenHash: string;
      expiresAt: Date;
    }) =>
      db.$transaction([
        db.verificationToken.updateMany({
          where: { userId: data.userId, type: data.type, usedAt: null },
          data: { usedAt: new Date() },
        }),
        db.verificationToken.create({ data }),
      ]),

    findVerificationToken: (tokenHash: string) =>
      db.verificationToken.findUnique({
        where: { tokenHash },
        include: {
          user: {
            select: {
              id: true,
              institutionId: true,
              email: true,
              name: true,
              role: true,
              status: true,
              institution: { select: { name: true } },
            },
          },
        },
      }),

    verifyEmail: (tokenId: string, userId: string, now: Date) =>
      db.$transaction(async (tx) => {
        if (!(await consume(tx, tokenId, now))) return false;
        await tx.user.update({ where: { id: userId }, data: { emailVerifiedAt: now } });
        return true;
      }),

    /** An unclaimed allow-list row: exact reg no, email in any letter case. */
    findAllowlistEntry: (institutionId: string, regNo: string, email: string) =>
      forTenant(institutionId).studentAllowlist.findFirst({
        where: { regNo, email: { equals: email, mode: 'insensitive' }, claimedAt: null },
      }),

    /** Claims the allow-list row and creates the student, or returns null if it was claimed first. */
    registerStudent: (
      institutionId: string,
      entryId: string,
      user: { email: string; name: string; passwordHash: string },
      now: Date,
    ) =>
      forTenant(institutionId).$transaction(async (tx) => {
        const { count } = await tx.studentAllowlist.updateMany({
          where: { id: entryId, claimedAt: null },
          data: { claimedAt: now },
        });
        if (count === 0) return null;
        return tx.user.create({
          data: { ...user, role: 'STUDENT', status: 'ACTIVE', consentAt: now },
        });
      }),

    /** Sets the first password and activates the invited account, all or nothing. */
    acceptInvite: (tokenId: string, userId: string, passwordHash: string, now: Date) =>
      db.$transaction(async (tx) => {
        if (!(await consume(tx, tokenId, now))) return false;
        // The invite reached this inbox, so the address is verified too.
        await tx.user.update({
          where: { id: userId, status: 'INVITED' },
          data: { passwordHash, status: 'ACTIVE', emailVerifiedAt: now },
        });
        return true;
      }),

    /** Sets the password, ends every session and audits it, all or nothing. */
    resetPassword: (
      tokenId: string,
      user: { id: string; institutionId: string | null },
      passwordHash: string,
      now: Date,
      ip: string | undefined,
    ) =>
      db.$transaction(async (tx) => {
        if (!(await consume(tx, tokenId, now))) return false;
        await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
        await tx.refreshToken.updateMany({
          where: { userId: user.id, revokedAt: null },
          data: { revokedAt: now },
        });
        await tx.auditLog.create({
          data: {
            action: 'auth.password_reset',
            actorId: user.id,
            institutionId: user.institutionId,
            entityType: 'User',
            entityId: user.id,
            ip,
          },
        });
        return true;
      }),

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
