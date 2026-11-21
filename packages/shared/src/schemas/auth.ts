import { z } from 'zod';
import { ROLES } from '../permissions.js';
import { emailSchema } from './common.js';
import { PASSWORD_MAX_LENGTH } from './password.js';

export const institutionSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(63, 'A college code is at most 63 characters.')
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Enter the college code your T&P cell gave you: letters, digits and hyphens.',
  );

export const loginSchema = z.object({
  email: emailSchema,
  // Login only caps the length, so a stricter policy never locks out an existing password.
  // 128 code points take at most 256 UTF-16 units.
  password: z
    .string()
    .min(1, 'Enter your password.')
    .max(PASSWORD_MAX_LENGTH * 2),
  /** Omitted only by the platform admin, who belongs to no institution. */
  institution: institutionSlugSchema.optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const authUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.enum(ROLES),
  institutionId: z.string().nullable(),
  institutionName: z.string().nullable(),
  twoFactorEnabled: z.boolean(),
  /** The super admin acting as this user, while they are. */
  impersonatedBy: z.string().nullable(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

export const userResponseSchema = z.object({ user: authUserSchema });

export const twoFactorChallengeSchema = z.object({
  twoFactorRequired: z.literal(true),
  challengeId: z.string(),
});

export const loginResponseSchema = z.union([userResponseSchema, twoFactorChallengeSchema]);
export type LoginResponse = z.infer<typeof loginResponseSchema>;

export const sessionSchema = z.object({
  id: z.string(),
  userAgent: z.string().nullable(),
  ip: z.string().nullable(),
  lastUsedAt: z.iso.datetime(),
  current: z.boolean(),
});
export type Session = z.infer<typeof sessionSchema>;

export const sessionsResponseSchema = z.object({ data: z.array(sessionSchema) });

/** A session is a refresh-token family; its id survives rotation. */
export const sessionIdParams = z.object({ id: z.uuid() });

/** Forgot password: the same identity as login, without the password. */
export const forgotPasswordSchema = loginSchema.omit({ password: true });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

/** The raw token from an emailed link: 32 random bytes, base64url. */
export const emailedTokenSchema = z.string().regex(/^[\w-]{43}$/);

export const confirmEmailSchema = z.object({ token: emailedTokenSchema });

export const resetPasswordSchema = z.object({
  token: emailedTokenSchema,
  // The full policy needs the account (staff length, email), so the API checks it after lookup.
  password: z
    .string()
    .min(1, 'Enter your password.')
    .max(PASSWORD_MAX_LENGTH * 2),
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/** Student sign-up: must match the college's allow-list, and the student must consent. */
export const registerStudentSchema = z.object({
  institution: institutionSlugSchema,
  regNo: z
    .string()
    .trim()
    .min(1, 'Enter your registration number.')
    .max(50, 'A registration number is at most 50 characters.'),
  email: emailSchema,
  // The student policy is applied by the API together with the email check.
  password: z
    .string()
    .min(1, 'Enter your password.')
    .max(PASSWORD_MAX_LENGTH * 2),
  /** Agreement to the data-processing notice (DPDP Act 2023); must be explicitly true. */
  consent: z.literal(true),
});
export type RegisterStudentInput = z.infer<typeof registerStudentSchema>;

/** A 6-digit authenticator code, or a recovery code (`xxxxx-xxxxx`, hyphen and case optional). */
export const twoFactorCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^(\d{6}|[0-9a-f]{5}-?[0-9a-f]{5})$/);

export const twoFactorSetupResponseSchema = z.object({
  otpauthUrl: z.string(),
  /** PNG data URL of the same otpauth URL. */
  qrCode: z.string(),
});

export const enableTwoFactorSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/),
});

export const twoFactorEnabledResponseSchema = z.object({
  user: authUserSchema,
  /** Shown once; each signs in a single time without the authenticator. */
  recoveryCodes: z.array(z.string()),
});

export const twoFactorChallengeAnswerSchema = z.object({
  challengeId: z.string().min(1).max(64),
  code: twoFactorCodeSchema,
});
export type TwoFactorChallengeAnswer = z.infer<typeof twoFactorChallengeAnswerSchema>;

export const disableTwoFactorSchema = z.object({
  password: z
    .string()
    .min(1, 'Enter your password.')
    .max(PASSWORD_MAX_LENGTH * 2),
  code: twoFactorCodeSchema,
});
export type DisableTwoFactorInput = z.infer<typeof disableTwoFactorSchema>;
