import { z } from 'zod';
import { idSchema } from './common.js';

export const ONBOARDING_STEPS = 6;

/** An IANA zone the runtime knows, like Asia/Kolkata. */
export const timezoneSchema = z.string().refine((zone) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}, 'Choose a time zone from the list.');

/** The top of the college's CGPA scale, like 10 or 4, with at most 2 decimals. */
export const cgpaScaleSchema = z
  .string()
  .trim()
  .regex(/^\d{1,2}(\.\d{1,2})?$/, 'Enter the scale as a number, like 10.')
  .refine((v) => Number(v) >= 1 && Number(v) <= 10, 'Use a scale between 1 and 10.');

export const institutionSettingsSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  timezone: z.string(),
  /** Decimal as a string, so no precision is lost. */
  cgpaScale: z.string(),
  trialEndsAt: z.iso.datetime().nullable(),
  onboardingStep: z.number().int(),
  onboardingCompleted: z.boolean(),
});
export type InstitutionSettings = z.infer<typeof institutionSettingsSchema>;

export const institutionNameSchema = z
  .string()
  .trim()
  .min(2, 'Enter your college’s name.')
  .max(200, 'Use at most 200 characters.');

export const updateInstitutionSchema = z
  .object({
    name: institutionNameSchema,
    timezone: timezoneSchema,
    cgpaScale: cgpaScaleSchema,
    onboardingStep: z.number().int().min(1).max(ONBOARDING_STEPS),
    /** Finishes the setup wizard; it cannot be undone. */
    onboardingCompleted: z.literal(true),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Send at least one setting.');
export type UpdateInstitutionInput = z.infer<typeof updateInstitutionSchema>;

export const departmentSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  degreeName: z.string().nullable(),
  isActive: z.boolean(),
});
export type Department = z.infer<typeof departmentSchema>;

const departmentName = z
  .string()
  .trim()
  .min(1, 'Enter the department’s name.')
  .max(120, 'Use at most 120 characters.');

/** The degree as printed on a resume, e.g. "B.Tech in Computer Science and Engineering". */
const degreeName = z
  .string()
  .trim()
  .max(120, 'Use at most 120 characters.')
  .transform((v) => v || null)
  .nullable();

export const createDepartmentSchema = z.object({
  /** The short code students and the student list use, like CSE or CSE_AIML. */
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_]{1,20}$/, 'Use up to 20 letters, digits or underscores, like CSE_AIML.'),
  name: departmentName,
  degreeName: degreeName.optional(),
});
export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;

export const updateDepartmentSchema = z
  .object({ name: departmentName, degreeName, isActive: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Send a name, degree name or active flag.');
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;

export const departmentIdParams = z.object({ id: idSchema });

export const placementTierSchema = z.object({
  name: z.string().trim().min(1, 'Name the tier.').max(40, 'Use at most 40 characters.'),
  /** Lowest CTC in the tier, in paise. */
  minCtcPaise: z.number().int().nonnegative(),
});
export type PlacementTier = z.infer<typeof placementTierSchema>;

export const placementPolicySchema = z.object({
  maxOffers: z
    .number('Enter a number.')
    .int('Enter a whole number.')
    .min(1, 'Allow at least 1 offer.')
    .max(20, 'Use at most 20.'),
  /** Ascending by minimum CTC; a placed student can move only to a higher tier. */
  tiers: z
    .array(placementTierSchema)
    .max(10, 'Use at most 10 tiers.')
    .refine(
      (tiers) => tiers.every((t, i) => i === 0 || t.minCtcPaise > (tiers[i - 1]?.minCtcPaise ?? 0)),
      'Each tier needs a higher minimum CTC than the one before it.',
    )
    .refine(
      (tiers) => new Set(tiers.map((t) => t.name.toLowerCase())).size === tiers.length,
      'Give every tier a different name.',
    ),
  blockAfterAccept: z.boolean(),
  allowUpgrade: z.boolean(),
});
export type PlacementPolicy = z.infer<typeof placementPolicySchema>;
