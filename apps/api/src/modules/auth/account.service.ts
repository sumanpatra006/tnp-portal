import { randomBytes } from 'node:crypto';
import type { VerificationTokenType } from '@tnp/db';
import {
  passwordSchema,
  usesStaffPasswordPolicy,
  type ForgotPasswordInput,
  type InviteDetails,
  type RegisterStudentInput,
  type ResetPasswordInput,
  type Role,
} from '@tnp/shared';
import { z } from 'zod';
import { isCommonPassword } from '../../assets/common-passwords.js';
import type { Mailer } from '../../config/mailer.js';
import { AppError } from '../../utils/AppError.js';
import { auditRecord } from '../audit/index.js';
import type { AuthRepository } from './auth.repository.js';
import type { passwordService } from './password.service.js';
import { hashToken } from './token.service.js';

const HOUR_MS = 3_600_000;
export const EMAIL_VERIFY_TTL_MS = 24 * HOUR_MS;
export const PASSWORD_RESET_TTL_MS = 30 * 60_000;
export const INVITE_TTL_MS = 7 * 24 * HOUR_MS;

type Actor = { id: string; institutionId: string | null };

export type AccountServiceDeps = {
  repo: AuthRepository;
  passwords: typeof passwordService;
  mailer: Mailer;
  webOrigin: string;
  /** Runs work after the response is sent and logs its failure. */
  background: (task: () => Promise<void>) => void;
};

const registrationNotAllowed = () =>
  new AppError(
    'REGISTRATION_NOT_ALLOWED',
    403,
    'We could not register you with these details. Check them, or contact your T&P cell.',
  );

const invalidToken = () =>
  new AppError('INVALID_TOKEN', 400, 'This link is invalid or has expired. Ask for a new one.');

export function createAccountService({
  repo,
  passwords,
  mailer,
  webOrigin,
  background,
}: AccountServiceDeps) {
  const link = (path: string, token: string) => new URL(`${path}?token=${token}`, webOrigin).href;

  const issue = async (userId: string, type: VerificationTokenType, ttlMs: number) => {
    const token = randomBytes(32).toString('base64url');
    await repo.issueVerificationToken({
      userId,
      type,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + ttlMs),
    });
    return token;
  };

  /** The unused, unexpired token of `type`, or INVALID_TOKEN. */
  const redeemable = async (raw: string, type: VerificationTokenType) => {
    const row = await repo.findVerificationToken(hashToken(raw));
    if (!row || row.type !== type || row.usedAt || row.expiresAt <= new Date()) {
      throw invalidToken();
    }
    if (row.user.status === 'SUSPENDED') throw invalidToken();
    if (type === 'INVITE' && row.user.status !== 'INVITED') throw invalidToken();
    return row;
  };

  const sendVerification = async (user: { id: string; email: string }) => {
    const token = await issue(user.id, 'EMAIL_VERIFY', EMAIL_VERIFY_TTL_MS);
    background(() =>
      mailer.send({
        to: user.email,
        subject: 'Verify your email address',
        text: `Open this link to verify your email address:\n\n${link('/verify-email', token)}\n\nThe link expires in 24 hours. If you did not ask for it, ignore this email.`,
      }),
    );
  };

  /** Full password policy for the account; a refusal is a 400 on `password`. */
  const checkPolicy = (user: { role: Role; email: string }, password: string) => {
    const policy = passwordSchema({
      staff: usesStaffPasswordPolicy(user.role),
      email: user.email,
      isCommon: isCommonPassword,
    });
    z.object({ password: policy }).parse({ password });
  };

  return {
    sendVerification,

    /** The full password policy for a new account of `role`; a refusal is a 400 on `password`. */
    checkPolicy,

    async requestEmailVerification(actor: Actor) {
      const user = await repo.findUser(actor.institutionId, { id: actor.id });
      if (!user || user.emailVerifiedAt) return;
      await sendVerification(user);
    },

    /**
     * Creates an active, unverified student account from an unclaimed allow-list row and emails
     * a verification link. Every refusal is the same REGISTRATION_NOT_ALLOWED.
     */
    async registerStudent(input: RegisterStudentInput) {
      const { institutionId, user: existing } = await repo.findUserForSignIn(
        input.institution,
        input.email,
      );
      const entry = institutionId
        ? await repo.findAllowlistEntry(institutionId, input.regNo, input.email)
        : null;
      if (!institutionId || !entry || existing) throw registrationNotAllowed();

      checkPolicy({ role: 'STUDENT', email: input.email }, input.password);
      const passwordHash = await passwords.hash(input.password);
      const user = await repo.registerStudent(
        institutionId,
        entry.id,
        { email: input.email, name: entry.name, passwordHash },
        new Date(),
      );
      if (!user) throw registrationNotAllowed();
      await sendVerification(user);
      return user;
    },

    async confirmEmail(raw: string) {
      const row = await redeemable(raw, 'EMAIL_VERIFY');
      if (!(await repo.verifyEmail(row.id, row.userId, new Date()))) throw invalidToken();
    },

    /** Answers the same way whether or not the account exists. */
    async forgotPassword({ email, institution }: ForgotPasswordInput) {
      const { user } = await repo.findUserForSignIn(institution, email);
      // Invited accounts without a password set it through their invite instead.
      if (!user?.passwordHash || user.status === 'SUSPENDED') return;
      // Issuing and sending happen after the response, so a real account answers no slower.
      background(async () => {
        const token = await issue(user.id, 'PASSWORD_RESET', PASSWORD_RESET_TTL_MS);
        await mailer.send({
          to: user.email,
          subject: 'Reset your password',
          text: `Open this link to choose a new password:\n\n${link('/reset-password', token)}\n\nThe link expires in 30 minutes and signs you out everywhere. If you did not ask for it, ignore this email.`,
        });
      });
    },

    async resetPassword({ token, password }: ResetPasswordInput, ip: string | undefined) {
      const row = await redeemable(token, 'PASSWORD_RESET');
      checkPolicy(row.user, password);
      const hash = await passwords.hash(password);
      const audit = auditRecord({
        institutionId: row.user.institutionId,
        actorId: row.user.id,
        action: 'auth.password_reset',
        entityType: 'User',
        entityId: row.user.id,
        ip,
      });
      if (!(await repo.resetPassword(row.id, row.user.id, hash, new Date(), audit))) {
        throw invalidToken();
      }
    },

    /** Emails a 7-day link with which an invited user sets their password. */
    async sendInvite(user: { id: string; email: string; name: string }, institutionName: string) {
      const token = await issue(user.id, 'INVITE', INVITE_TTL_MS);
      background(() =>
        mailer.send({
          to: user.email,
          subject: `You are invited to ${institutionName} on the T&P Portal`,
          text: `Hello ${user.name},

You have been invited to the ${institutionName} placement portal. Open this link to set your password:

${new URL(`/invite/${token}`, webOrigin).href}

The link expires in 7 days.`,
        }),
      );
    },

    async inviteDetails(raw: string): Promise<InviteDetails> {
      const { user } = await redeemable(raw, 'INVITE');
      return { email: user.email, name: user.name, institutionName: user.institution?.name ?? '' };
    },

    /** Sets the first password and activates the account; returns the user to sign in. */
    async acceptInvite(raw: string, password: string) {
      const row = await redeemable(raw, 'INVITE');
      checkPolicy(row.user, password);
      const hash = await passwords.hash(password);
      if (!(await repo.acceptInvite(row.id, row.user.id, hash, new Date()))) throw invalidToken();
      return row.user;
    },
  };
}

export type AccountService = ReturnType<typeof createAccountService>;
