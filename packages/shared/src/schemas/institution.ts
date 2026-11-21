import { z } from 'zod';
import { emailSchema } from './common.js';
import { PASSWORD_MAX_LENGTH } from './password.js';

export const TRIAL_DAYS = 30;

/** Codes that name parts of the product or could pass for us, so no college may take them. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  'admin',
  'api',
  'app',
  'auth',
  'billing',
  'demo',
  'docs',
  'help',
  'legal',
  'login',
  'mail',
  'onboarding',
  'platform',
  'recruiter',
  'register',
  'share',
  'signup',
  'static',
  'status',
  'student',
  'support',
  'test',
  'tnp',
  'www',
]);

/** The college code chosen at sign-up: what everyone at the college types when they sign in. */
export const newInstitutionSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Use at least 3 characters.')
  .max(40, 'Use at most 40 characters.')
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Use lowercase letters, digits and single hyphens, like nit-trichy.',
  )
  .refine((slug) => !RESERVED_SLUGS.has(slug), 'This code is reserved. Choose another one.');

/** Self-serve sign-up: a new college and its first admin, who starts a free trial. */
export const institutionSignupSchema = z.object({
  collegeName: z
    .string()
    .trim()
    .min(2, 'Enter your college’s name.')
    .max(200, 'Use at most 200 characters.'),
  slug: newInstitutionSlugSchema,
  adminName: z.string().trim().min(1, 'Enter your name.').max(100, 'Use at most 100 characters.'),
  email: emailSchema,
  // The staff policy (length, email name, common passwords) is checked by the API.
  password: z
    .string()
    .min(1, 'Enter a password.')
    .max(PASSWORD_MAX_LENGTH * 2),
  /** Agreement to the terms and privacy notice (DPDP Act 2023); must be explicitly true. */
  consent: z.literal(true, 'Agree to the terms to continue.'),
  turnstileToken: z
    .string()
    .min(1, 'Complete the check above the button.')
    .max(2048, 'Complete the check above the button.'),
});
export type InstitutionSignupInput = z.infer<typeof institutionSignupSchema>;

export const institutionSignupResponseSchema = z.object({
  institution: z.object({ slug: z.string(), trialEndsAt: z.iso.datetime() }),
});
export type InstitutionSignupResponse = z.infer<typeof institutionSignupResponseSchema>;
