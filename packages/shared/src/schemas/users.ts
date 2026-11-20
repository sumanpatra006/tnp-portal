import { z } from 'zod';
import { ROLES } from '../permissions.js';
import { emailedTokenSchema } from './auth.js';
import { emailSchema, idSchema } from './common.js';
import { PASSWORD_MAX_LENGTH } from './password.js';

/** Roles an institution's admin can invite staff into, and move staff between. */
export const STAFF_ROLES = ['COLLEGE_ADMIN', 'TNP_OFFICER', 'TNP_STAFF'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const USER_STATUSES = ['INVITED', 'ACTIVE', 'SUSPENDED'] as const;

export const inviteStaffSchema = z.object({
  email: emailSchema,
  name: z.string().trim().min(1).max(120),
  role: z.enum(STAFF_ROLES),
});
export type InviteStaffInput = z.infer<typeof inviteStaffSchema>;

export const updateUserSchema = z
  .object({
    role: z.enum(STAFF_ROLES).optional(),
    suspended: z.boolean().optional(),
  })
  .refine((v) => v.role !== undefined || v.suspended !== undefined, {
    message: 'Send a role, a suspension, or both.',
  });
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const userIdParams = z.object({ id: idSchema });

export const userSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.enum(ROLES),
  status: z.enum(USER_STATUSES),
  lastLoginAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type UserSummary = z.infer<typeof userSummarySchema>;

export const usersPageSchema = z.object({
  data: z.array(userSummarySchema),
  nextCursor: z.string().nullable(),
});

export const inviteTokenParams = z.object({ token: emailedTokenSchema });

export const inviteDetailsSchema = z.object({
  email: z.string(),
  name: z.string(),
  institutionName: z.string(),
});
export type InviteDetails = z.infer<typeof inviteDetailsSchema>;

export const acceptInviteSchema = z.object({
  // The staff policy is applied by the API, which knows the invited account.
  password: z
    .string()
    .min(1, 'Enter your password.')
    .max(PASSWORD_MAX_LENGTH * 2),
});
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;
