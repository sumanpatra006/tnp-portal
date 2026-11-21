import { z } from 'zod';
import { cursorPaginationQuery, idSchema } from './common.js';
import {
  CHANGE_REQUEST_STATUSES,
  changeRequestSchema,
  profileFieldsSchema,
  VERIFICATION_STATUSES,
} from './profile.js';

const note = (what: string) =>
  z.string().trim().min(1, `Enter ${what}.`).max(1000, 'Use at most 1,000 characters.');

export const verificationQueueQuery = cursorPaginationQuery.extend({
  status: z.enum(VERIFICATION_STATUSES).default('SUBMITTED'),
  departmentId: idSchema.optional(),
  graduationYear: z.coerce.number().int().min(2000).max(2100).optional(),
});
export type VerificationQueueQuery = z.infer<typeof verificationQueueQuery>;

export const verificationQueueItemSchema = z.object({
  id: z.string(),
  regNo: z.string(),
  name: z.string(),
  department: z.object({ id: z.string(), code: z.string() }),
  graduationYear: z.int(),
  verificationStatus: z.enum(VERIFICATION_STATUSES),
  profileCompleted: z.boolean(),
  submittedAt: z.iso.datetime().nullable(),
  pendingDocuments: z.int(),
  pendingChangeRequests: z.int(),
});
export type VerificationQueueItem = z.infer<typeof verificationQueueItemSchema>;

export const rejectDocumentSchema = z.object({ reason: note('the reason') });
export const requestChangesSchema = z.object({ comment: note('what needs to change') });
export const reviewChangeRequestSchema = z.object({ note: note('a note').optional() });
export const bulkVerifySchema = z.object({
  studentIds: z.array(idSchema).min(1).max(100),
});

export const bulkVerifyResultSchema = z.object({
  verified: z.array(z.string()),
  skipped: z.array(z.object({ id: z.string(), reason: z.string() })),
});

/** Only the fields that lock on verification can be asked for, and at least one. */
export const createChangeRequestSchema = z.object({
  changes: profileFieldsSchema
    .pick({
      gender: true,
      dateOfBirth: true,
      cgpa: true,
      activeBacklogs: true,
      totalBacklogs: true,
      gapYears: true,
    })
    .partial()
    .refine((c) => Object.keys(c).length > 0, 'Choose at least one field to change.'),
  reason: note('why it should change'),
});
export type CreateChangeRequestInput = z.infer<typeof createChangeRequestSchema>;

export const changeRequestQueueQuery = cursorPaginationQuery.extend({
  status: z.enum(CHANGE_REQUEST_STATUSES).default('PENDING'),
});

export const changeRequestQueueItemSchema = changeRequestSchema.extend({
  student: z.object({
    id: z.string(),
    regNo: z.string(),
    name: z.string(),
    departmentCode: z.string(),
  }),
});
