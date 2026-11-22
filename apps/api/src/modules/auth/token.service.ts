import {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import { ROLES, type Role } from '@tnp/shared';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { AppError } from '../../utils/AppError.js';
import { auditRecord } from '../audit/index.js';
import type { AuthRepository } from './auth.repository.js';

export const ACCESS_TTL_SECONDS = 15 * 60;
const DAY_MS = 86_400_000;
export const REFRESH_SLIDING_MS = 7 * DAY_MS;
export const REFRESH_ABSOLUTE_MS = 30 * DAY_MS;

/** Where a session is used from; stored for the sessions list. */
export type Device = { ip?: string; userAgent?: string };

export type AccessClaims = {
  sub: string;
  iid: string | null;
  role: Role;
  permsV: number;
  /** Two-factor setup required: the user may only reach the 2FA setup routes. */
  tfr?: boolean;
  /** Set while a super admin acts as this user: the admin's user id. */
  imp?: string;
};
export type TokenConfig = {
  privateKey: string;
  publicKey: string;
  issuer: string;
  audience: string;
};

const accessPayload = z.object({
  sub: z.string().min(1),
  iid: z.string().min(1).nullable(),
  role: z.enum(ROLES),
  perms_v: z.number().int(),
  tfr: z.boolean().default(false),
  imp: z.string().min(1).optional(),
  jti: z.string().min(1),
});

const unauthenticated = () => new AppError('UNAUTHENTICATED', 401, 'Your session has ended.');

/** Refresh tokens are stored only as their SHA-256 hash. */
export const hashToken = (raw: string) => createHash('sha256').update(raw).digest('hex');

export function createTokenService(
  config: TokenConfig,
  repo: AuthRepository,
  now: () => Date = () => new Date(),
) {
  const { issuer, audience } = config;
  // Parsed once: given PEM text, jsonwebtoken would parse the key again on every call.
  const privateKey = createPrivateKey(config.privateKey);
  const publicKey = createPublicKey(config.publicKey);

  // 7 days from now, but never past 30 days from the start of the session (the family).
  // createdAt comes from the same clock as expiresAt, so the 30-day cap never drifts with the DB clock.
  const nextRefresh = (
    userId: string,
    familyId: string,
    familyStartedAt: Date,
    { ip = null, userAgent = null }: { ip?: string | null; userAgent?: string | null },
  ) => {
    const token = randomBytes(32).toString('base64url');
    const createdAt = now();
    const expiresAt = new Date(
      Math.min(
        createdAt.getTime() + REFRESH_SLIDING_MS,
        familyStartedAt.getTime() + REFRESH_ABSOLUTE_MS,
      ),
    );
    const tokenHash = hashToken(token);
    const row = { userId, familyId, tokenHash, expiresAt, createdAt, ip, userAgent };
    return { token, expiresAt, row };
  };

  return {
    signAccess: (
      { sub, iid, role, permsV, tfr = false, imp }: AccessClaims,
      ttlSeconds = ACCESS_TTL_SECONDS,
    ) =>
      jwt.sign({ iid, role, perms_v: permsV, tfr, ...(imp ? { imp } : {}) }, privateKey, {
        algorithm: 'ES256',
        expiresIn: ttlSeconds,
        issuer,
        audience,
        subject: sub,
        jwtid: randomUUID(),
      }),

    /** Accepts only ES256 tokens from our issuer for our audience that have not expired. */
    verifyAccess(token: string): AccessClaims & { jti: string } {
      let decoded: unknown;
      try {
        decoded = jwt.verify(token, publicKey, { algorithms: ['ES256'], issuer, audience });
      } catch {
        throw unauthenticated();
      }
      const parsed = accessPayload.safeParse(decoded);
      if (!parsed.success) throw unauthenticated();
      const { sub, iid, role, perms_v, tfr, imp, jti } = parsed.data;
      return { sub, iid, role, permsV: perms_v, tfr, imp, jti };
    },

    /** Starts a new session (a new token family), e.g. at login. */
    async issueRefresh(userId: string, device: Device = {}) {
      const { token, expiresAt, row } = nextRefresh(userId, randomUUID(), now(), device);
      await repo.createRefreshToken(row);
      return { token, expiresAt };
    },

    /**
     * Swaps a refresh token for a new one in the same family. Presenting a token that was already
     * rotated means it was copied: the whole family is revoked and the reuse is audited.
     */
    async rotate(raw: string, device: Device = {}) {
      const current = await repo.findRefreshToken(hashToken(raw));
      if (!current) throw unauthenticated();

      const revokeFamily = async () => {
        await repo.revokeFamilyForReuse(
          current.familyId,
          now(),
          auditRecord({
            institutionId: current.user.institutionId,
            actorId: current.userId,
            action: 'auth.refresh_reuse',
            entityType: 'RefreshTokenFamily',
            entityId: current.familyId,
            ip: device.ip,
          }),
        );
        return unauthenticated();
      };

      if (current.revokedAt) throw await revokeFamily();
      if (current.expiresAt <= now()) throw unauthenticated();

      const next = nextRefresh(current.userId, current.familyId, current.familyStartedAt, device);
      // Lost a race with another rotation of the same token: that is reuse too.
      if (!(await repo.replaceRefreshToken(current.id, next.row, now())))
        throw await revokeFamily();
      return {
        userId: current.userId,
        institutionId: current.user.institutionId,
        token: next.token,
        expiresAt: next.expiresAt,
      };
    },

    /** Ends one session (logout). Unknown or already revoked tokens are ignored. */
    revoke: async (raw: string) => {
      await repo.revokeByHash(hashToken(raw), now());
    },

    /** Ends every session of the user (log out everywhere, password reset). */
    revokeAll: async (userId: string) => {
      await repo.revokeAllForUser(userId, now());
    },
  };
}

export type TokenService = ReturnType<typeof createTokenService>;
