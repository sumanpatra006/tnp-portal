import { randomBytes } from 'node:crypto';
import {
  IMPERSONATION_MINUTES,
  PERMISSIONS_VERSION,
  requiresTwoFactor,
  type LoginInput,
  type Role,
} from '@tnp/shared';
import { AppError } from '../../utils/AppError.js';
import type { AuditService } from '../audit/index.js';
import { toAuthUser, toSession } from './auth.dto.js';
import type { AuthRepository } from './auth.repository.js';
import type { passwordService } from './password.service.js';
import { hashToken, type Device, type TokenService } from './token.service.js';

type Actor = { id: string; institutionId: string | null; imp?: string };
type UserRow = {
  id: string;
  name: string;
  email: string;
  role: Role;
  institutionId: string | null;
  totpEnabledAt: Date | null;
  emailVerifiedAt: Date | null;
};

export type AuthServiceDeps = {
  repo: AuthRepository;
  /** Emails a fresh link to verify the user's address. */
  sendVerification: (user: { id: string; email: string }) => Promise<void>;
  audit: Pick<AuditService, 'log'>;
  tokens: TokenService;
  passwords: typeof passwordService;
  /** Issues the id a 2FA user answers with after the password step. */
  twoFactorChallenges: {
    create: (user: { id: string; institutionId: string | null }) => Promise<string>;
  };
};

const invalidCredentials = () =>
  new AppError('INVALID_CREDENTIALS', 401, 'The email, password or college is not correct.');
const sessionEnded = () => new AppError('UNAUTHENTICATED', 401, 'Your session has ended.');

export function createAuthService({
  repo,
  sendVerification,
  audit,
  tokens,
  passwords,
  twoFactorChallenges,
}: AuthServiceDeps) {
  // Verifying against a hash of a random secret costs as much as a real account, so an unknown
  // email takes as long to reject as a wrong password.
  const dummyHash = passwords.hash(randomBytes(32).toString('hex'));

  const signIn = (user: UserRow, refresh: { token: string; expiresAt: Date }) => ({
    user: toAuthUser(user),
    access: tokens.signAccess({
      sub: user.id,
      iid: user.institutionId,
      role: user.role,
      permsV: PERMISSIONS_VERSION,
      tfr: requiresTwoFactor(user.role) && !user.totpEnabledAt,
    }),
    refresh: refresh.token,
    refreshExpiresAt: refresh.expiresAt,
  });

  /** The last step of every sign-in: lastLoginAt, the success audit, and a new session. */
  const completeSignIn = async (user: UserRow, device: Device) => {
    await repo.updateUser(user.institutionId, user.id, { lastLoginAt: new Date() });
    await audit.log({
      action: 'auth.login_success',
      actorId: user.id,
      institutionId: user.institutionId,
      entityType: 'User',
      entityId: user.id,
      ip: device.ip,
    });
    return signIn(user, await tokens.issueRefresh(user.id, device));
  };

  const refresh = async (raw: string | undefined, device: Device) => {
    if (!raw) throw sessionEnded();
    const rotated = await tokens.rotate(raw, device);
    const user = await repo.findUser(rotated.institutionId, { id: rotated.userId });
    if (!user || user.status === 'SUSPENDED') {
      await tokens.revokeAll(rotated.userId);
      throw sessionEnded();
    }
    return signIn(user, rotated);
  };

  return {
    completeSignIn,

    /** Signs a user in without a password step, e.g. right after they accept an invite. */
    startSession: async (user: UserRow, device: Device) =>
      signIn(user, await tokens.issueRefresh(user.id, device)),

    /** Ends every session of a user, e.g. when an admin suspends them or changes their role. */
    revokeAllSessions: (userId: string) => tokens.revokeAll(userId),

    /** No institution means the platform admin, who belongs to none. */
    async login({ email, password, institution }: LoginInput, device: Device) {
      const { institutionId, user } = await repo.findUserForSignIn(institution, email);
      const valid = await passwords.verify(user?.passwordHash ?? (await dummyHash), password);

      if (!user?.passwordHash || !valid || user.status === 'SUSPENDED') {
        await audit.log({
          action: 'auth.login_failed',
          actorId: user?.id ?? null,
          institutionId: institutionId ?? null,
          entityType: 'User',
          entityId: user?.id ?? 'unknown',
          ip: device.ip,
        });
        throw invalidCredentials();
      }

      // Accounts that need 2FA also need a proven inbox. Only reached with the right password,
      // so it reveals nothing about which accounts exist.
      if (requiresTwoFactor(user.role) && !user.emailVerifiedAt) {
        await sendVerification(user);
        throw new AppError(
          'EMAIL_NOT_VERIFIED',
          403,
          'Verify your email address first. We sent you a new link.',
        );
      }

      if (passwords.needsRehash(user.passwordHash)) {
        await repo.updateUser(user.institutionId, user.id, {
          passwordHash: await passwords.hash(password),
        });
      }
      // The second factor finishes the sign-in, including lastLoginAt and the success audit.
      if (user.totpEnabledAt) {
        return {
          twoFactorRequired: true as const,
          challengeId: await twoFactorChallenges.create(user),
        };
      }
      return completeSignIn(user, device);
    },

    refresh,

    async logout(raw: string | undefined) {
      if (raw) await tokens.revoke(raw);
    },

    async logoutAll(actor: Actor, ip: string | undefined) {
      await tokens.revokeAll(actor.id);
      await audit.log({
        action: 'auth.logout_all',
        actorId: actor.id,
        institutionId: actor.institutionId,
        entityType: 'User',
        entityId: actor.id,
        ip,
      });
    },

    async me(actor: Actor) {
      const user = await repo.findUser(actor.institutionId, { id: actor.id });
      if (!user || user.status === 'SUSPENDED') throw sessionEnded();
      const admin = actor.imp ? await repo.findUser(null, { id: actor.imp }) : null;
      return toAuthUser(user, admin?.name ?? null);
    },

    /**
     * A super admin acts as a college user for support: a 30-minute access token with the admin's
     * id in `imp` and no refresh token, so it cannot be renewed. Starting it is audited, and so is
     * every request made with it (see authenticate).
     */
    async impersonate(admin: Actor, userId: string, ip: string | undefined) {
      const [platformAdmin, target] = await Promise.all([
        repo.findUser(null, { id: admin.id }),
        repo.findUserById(userId),
      ]);
      if (!platformAdmin) throw sessionEnded();
      if (!target?.institutionId || target.status !== 'ACTIVE') {
        throw new AppError('NOT_FOUND', 404, 'No active college user with this id.');
      }
      await audit.log({
        action: 'impersonation.start',
        actorId: admin.id,
        institutionId: target.institutionId,
        entityType: 'User',
        entityId: target.id,
        ip,
      });
      return {
        user: toAuthUser(target, platformAdmin.name),
        access: tokens.signAccess(
          {
            sub: target.id,
            iid: target.institutionId,
            role: target.role,
            permsV: PERMISSIONS_VERSION,
            imp: admin.id,
          },
          IMPERSONATION_MINUTES * 60,
        ),
      };
    },

    /** Ends acting as a user: back to the admin's own session through their refresh cookie. */
    async endImpersonation(actor: Actor, refreshRaw: string | undefined, device: Device) {
      if (!actor.imp) throw new AppError('FORBIDDEN', 403, 'You are not acting as another user.');
      await audit.log({
        action: 'impersonation.end',
        actorId: actor.imp,
        institutionId: actor.institutionId,
        entityType: 'User',
        entityId: actor.id,
        ip: device.ip,
      });
      return refresh(refreshRaw, device);
    },

    async sessions(actor: Actor, currentRaw: string | undefined) {
      const rows = await repo.listSessions(actor.id, new Date());
      const currentHash = currentRaw ? hashToken(currentRaw) : undefined;
      return rows.map((row) => toSession(row, currentHash));
    },

    async revokeSession(actor: Actor, sessionId: string) {
      if (!(await repo.revokeSession(actor.id, sessionId, new Date()))) {
        throw new AppError('NOT_FOUND', 404, 'Session not found.');
      }
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
