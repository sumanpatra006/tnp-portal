import { randomBytes } from 'node:crypto';
import type { DisableTwoFactorInput, TwoFactorChallengeAnswer } from '@tnp/shared';
import { generateSecret, generateURI, verify } from 'otplib';
import QRCode from 'qrcode';
import { AppError } from '../../utils/AppError.js';
import { decrypt, encrypt } from '../../utils/crypto.js';
import { auditRecord } from '../audit/index.js';
import type { AuthRepository } from './auth.repository.js';
import type { AuthService } from './auth.service.js';
import type { passwordService } from './password.service.js';
import { hashToken, type Device } from './token.service.js';

const ISSUER = 'T&P Portal';
const RECOVERY_CODE_COUNT = 10;
/** ±30 s, i.e. one 30-second step either side of now. */
const EPOCH_TOLERANCE_SECONDS = 30;

type Actor = { id: string; institutionId: string | null };
type User = NonNullable<Awaited<ReturnType<AuthRepository['findUser']>>>;

export type TwoFactorChallenges = {
  /** The user a challenge was issued to, or null if it expired or was used. */
  find: (challengeId: string) => Promise<Actor | null>;
  /** Ends the challenge; false if it was already ended (e.g. by a concurrent answer). */
  consume: (challengeId: string) => Promise<boolean>;
};

export type TwoFactorServiceDeps = {
  repo: AuthRepository;
  auth: Pick<AuthService, 'startSession' | 'completeSignIn'>;
  passwords: typeof passwordService;
  challenges: TwoFactorChallenges;
  encryptionKey: Buffer;
};

const wrongCode = () =>
  new AppError('INVALID_TWO_FACTOR_CODE', 400, 'That code is not correct. Try the newest one.');
const conflict = (message: string) => new AppError('CONFLICT', 409, message);
const sessionEnded = () => new AppError('UNAUTHENTICATED', 401, 'Sign in again.');

/** `xxxxx-xxxxx`, lowercase hex. Stored as the SHA-256 of the 10 characters. */
const newRecoveryCode = () => {
  const hex = randomBytes(5).toString('hex');
  return `${hex.slice(0, 5)}-${hex.slice(5)}`;
};
const recoveryHash = (code: string) => hashToken(code.replace('-', '').toLowerCase());

const twoFactorAudit = (user: User, action: string, ip: string | undefined) =>
  auditRecord({
    institutionId: user.institutionId,
    actorId: user.id,
    action,
    entityType: 'User',
    entityId: user.id,
    ip,
  });

export function createTwoFactorService({
  repo,
  auth,
  passwords,
  challenges,
  encryptionKey,
}: TwoFactorServiceDeps) {
  const findActor = async (actor: Actor) => {
    const user = await repo.findUser(actor.institutionId, { id: actor.id });
    if (!user || user.status === 'SUSPENDED') throw sessionEnded();
    return user;
  };

  /** The time step a 6-digit code matched (not yet used), or null. */
  const totpStep = async (user: User, code: string) => {
    if (!user.totpSecret) return null;
    const result = await verify({
      secret: decrypt(encryptionKey, user.totpSecret),
      token: code,
      epochTolerance: EPOCH_TOLERANCE_SECONDS,
      ...(user.totpLastStep === null ? {} : { afterTimeStep: user.totpLastStep }),
    });
    return result.valid && 'timeStep' in result ? result.timeStep : null;
  };

  /** An authenticator code, or an unused recovery code (which is then spent). */
  const checkCode = async (user: User, code: string, ip: string | undefined) => {
    if (/^\d{6}$/.test(code)) {
      const step = await totpStep(user, code);
      return step !== null && (await repo.recordTotpStep(user.id, step));
    }
    const audit = twoFactorAudit(user, 'auth.2fa_recovery_used', ip);
    return repo.useRecoveryCode(user.id, recoveryHash(code), new Date(), audit);
  };

  return {
    /** Stores a new pending secret; 2FA is on only after `enable` proves the app has it. */
    async setup(actor: Actor) {
      const user = await findActor(actor);
      if (user.totpEnabledAt) throw conflict('Two-factor sign-in is already on.');
      const secret = generateSecret();
      await repo.updateUser(user.institutionId, user.id, {
        totpSecret: encrypt(encryptionKey, secret),
        totpLastStep: null,
      });
      const otpauthUrl = generateURI({ issuer: ISSUER, label: user.email, secret });
      return { otpauthUrl, qrCode: await QRCode.toDataURL(otpauthUrl) };
    },

    async enable(actor: Actor, code: string, device: Device) {
      const user = await findActor(actor);
      if (user.totpEnabledAt) throw conflict('Two-factor sign-in is already on.');
      if (!user.totpSecret) throw conflict('Start the two-factor setup first.');
      const step = await totpStep(user, code);
      if (step === null) throw wrongCode();

      const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
      const now = new Date();
      await repo.enableTwoFactor(
        user.id,
        step,
        recoveryCodes.map(recoveryHash),
        now,
        twoFactorAudit(user, 'auth.2fa_enable', device.ip),
      );
      // A fresh session, so the "setup required" mark on the old access token goes away.
      const session = await auth.startSession({ ...user, totpEnabledAt: now }, device);
      return { session, recoveryCodes };
    },

    /** Finishes a password sign-in that asked for the second factor. */
    async answerChallenge({ challengeId, code }: TwoFactorChallengeAnswer, device: Device) {
      const actor = await challenges.find(challengeId);
      if (!actor) throw sessionEnded();
      const user = await repo.findUser(actor.institutionId, { id: actor.id });
      if (!user?.totpEnabledAt || user.status === 'SUSPENDED') throw sessionEnded();
      if (!(await checkCode(user, code, device.ip))) throw wrongCode();
      if (!(await challenges.consume(challengeId))) throw sessionEnded();
      return auth.completeSignIn(user, device);
    },

    async disable(actor: Actor, { password, code }: DisableTwoFactorInput, device: Device) {
      const user = await findActor(actor);
      if (!user.totpEnabledAt) throw conflict('Two-factor sign-in is already off.');
      if (!user.passwordHash || !(await passwords.verify(user.passwordHash, password))) {
        throw new AppError('INVALID_CREDENTIALS', 401, 'The password is not correct.');
      }
      if (!(await checkCode(user, code, device.ip))) throw wrongCode();
      await repo.disableTwoFactor(user.id, twoFactorAudit(user, 'auth.2fa_disable', device.ip));
      // Re-issue the session so roles that require 2FA are sent to setup straight away.
      return auth.startSession({ ...user, totpEnabledAt: null }, device);
    },
  };
}

export type TwoFactorService = ReturnType<typeof createTwoFactorService>;
