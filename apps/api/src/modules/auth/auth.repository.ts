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
type UserKey = { id: string } | { email: string };
/** A finished audit row from the audit service, written in the same transaction as the change. */
type AuditRow = Prisma.AuditLogUncheckedCreateInput;

/**
 * Sign-in happens before there is a tenant context, so this repository takes the unscoped client
 * for refresh tokens (which have no institutionId), institution slugs, and audit rows that must
 * commit with the change they record. Users are
 * always read through the tenant client of the institution named at sign-in, or as the
 * institution-less platform admin.
 */
export function createAuthRepository(db: PrismaClient) {
  const withInstitution = { institution: { select: { name: true } } } as const;
  const findUser = (institutionId: string | null, where: UserKey) =>
    institutionId
      ? forTenant(institutionId).user.findFirst({ where, include: withInstitution })
      : db.user.findFirst({ where: { ...where, institutionId: null }, include: withInstitution });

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

    /** Any user by id, across institutions: only for platform support (impersonation). */
    findUserById: (id: string) => db.user.findUnique({ where: { id }, include: withInstitution }),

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
              totpEnabledAt: true,
              emailVerifiedAt: true,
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

    /**
     * Claims the allow-list row and creates the student with their profile, or returns null if
     * the row was claimed first. One transaction, so a student never exists without a profile.
     */
    registerStudent: (
      institutionId: string,
      entry: { id: string; regNo: string; departmentId: string; graduationYear: number },
      user: { email: string; name: string; passwordHash: string },
      now: Date,
    ) =>
      forTenant(institutionId).$transaction(async (tx) => {
        const { count } = await tx.studentAllowlist.updateMany({
          where: { id: entry.id, claimedAt: null },
          data: { claimedAt: now },
        });
        if (count === 0) return null;
        const created = await tx.user.create({
          data: { ...user, role: 'STUDENT', status: 'ACTIVE', consentAt: now },
          include: withInstitution,
        });
        await tx.studentProfile.create({
          data: {
            userId: created.id,
            regNo: entry.regNo,
            departmentId: entry.departmentId,
            graduationYear: entry.graduationYear,
            consentAt: now,
          } as Prisma.StudentProfileUncheckedCreateInput,
        });
        return created;
      }),

    /** Turns 2FA on with fresh recovery codes (replacing any old ones) and audits it. */
    enableTwoFactor: (
      userId: string,
      step: number,
      codeHashes: string[],
      now: Date,
      audit: AuditRow,
    ) =>
      db.$transaction([
        db.user.update({
          where: { id: userId },
          data: { totpEnabledAt: now, totpLastStep: step },
        }),
        db.recoveryCode.deleteMany({ where: { userId } }),
        db.recoveryCode.createMany({
          data: codeHashes.map((codeHash) => ({ userId, codeHash })),
        }),
        db.auditLog.create({ data: audit }),
      ]),

    disableTwoFactor: (userId: string, audit: AuditRow) =>
      db.$transaction([
        db.user.update({
          where: { id: userId },
          data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null },
        }),
        db.recoveryCode.deleteMany({ where: { userId } }),
        db.auditLog.create({ data: audit }),
      ]),

    /** Records an accepted TOTP step; false if this or a later step was already used (replay). */
    recordTotpStep: async (userId: string, step: number) =>
      (
        await db.user.updateMany({
          where: {
            id: userId,
            OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }],
          },
          data: { totpLastStep: step },
        })
      ).count > 0,

    /** Spends one unused recovery code and audits it; false if there is no such unused code. */
    useRecoveryCode: (userId: string, codeHash: string, now: Date, audit: AuditRow) =>
      db.$transaction(async (tx) => {
        const { count } = await tx.recoveryCode.updateMany({
          where: { userId, codeHash, usedAt: null },
          data: { usedAt: now },
        });
        if (count === 0) return false;
        await tx.auditLog.create({ data: audit });
        return true;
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
      userId: string,
      passwordHash: string,
      now: Date,
      audit: AuditRow,
    ) =>
      db.$transaction(async (tx) => {
        if (!(await consume(tx, tokenId, now))) return false;
        await tx.user.update({ where: { id: userId }, data: { passwordHash } });
        await tx.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: now },
        });
        await tx.auditLog.create({ data: audit });
        return true;
      }),

    updateUser: (
      institutionId: string | null,
      userId: string,
      data: { passwordHash?: string; lastLoginAt?: Date; totpSecret?: string; totpLastStep?: null },
    ) =>
      institutionId
        ? forTenant(institutionId).user.update({ where: { id: userId }, data })
        : db.user.update({ where: { id: userId, institutionId: null }, data }),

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

    revokeFamilyForReuse: (familyId: string, now: Date, audit: AuditRow) =>
      db.$transaction([
        db.refreshToken.updateMany({
          where: { familyId, revokedAt: null },
          data: { revokedAt: now },
        }),
        db.auditLog.create({ data: audit }),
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
