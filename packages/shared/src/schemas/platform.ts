import { z } from 'zod';
import { SUBSCRIPTION_STATUSES } from '../domain/entitlements.js';
import { ROLES } from '../permissions.js';
import { idSchema } from './common.js';
import { USER_STATUSES } from './users.js';

/** How long a super admin may act as another user; the token cannot be renewed. */
export const IMPERSONATION_MINUTES = 30;

export const platformInstitutionSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  isActive: z.boolean(),
  createdAt: z.iso.datetime(),
  plan: z.object({ code: z.string(), name: z.string() }).nullable(),
  subscriptionStatus: z.enum(SUBSCRIPTION_STATUSES).nullable(),
  trialEndsAt: z.iso.datetime().nullable(),
  usage: z.object({
    /** Accounts of every role, students included. */
    users: z.number().int(),
    /** Students on the official list, registered or not. */
    listedStudents: z.number().int(),
  }),
});
export type PlatformInstitution = z.infer<typeof platformInstitutionSchema>;

export const platformInstitutionsPageSchema = z.object({
  data: z.array(platformInstitutionSchema),
  nextCursor: z.string().nullable(),
});

export const platformInstitutionDetailSchema = z.object({
  institution: platformInstitutionSchema,
  /** Staff and recruiter accounts, the ones support may need to act as. */
  staff: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      email: z.string(),
      role: z.enum(ROLES),
      status: z.enum(USER_STATUSES),
    }),
  ),
  /** Every plan, for the override. */
  plans: z.array(z.object({ code: z.string(), name: z.string() })),
});
export type PlatformInstitutionDetail = z.infer<typeof platformInstitutionDetailSchema>;

export const platformInstitutionParams = z.object({ id: idSchema });
export const platformUserParams = z.object({ userId: idSchema });

export const overridePlanSchema = z.object({
  planCode: z.string().trim().min(1).max(40),
  status: z.enum(SUBSCRIPTION_STATUSES).optional(),
});
export type OverridePlanInput = z.infer<typeof overridePlanSchema>;
