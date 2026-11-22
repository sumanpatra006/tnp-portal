import { z } from 'zod';
import { eligibilityReasonSchema } from './drives.js';
import { cursorPaginationQuery, idSchema } from './common.js';
import { APPLICATION_STATUSES, ROUND_OUTCOMES } from '../statuses.js';
import { DRIVE_STATUSES } from './drives.js';

export const applyInputSchema = z.object({ jobProfileId: idSchema }).strict();
export type ApplyInput = z.infer<typeof applyInputSchema>;

/** The Idempotency-Key header a client sends with every apply. */
export const idempotencyKeySchema = z
  .string()
  .regex(/^[\w-]{8,100}$/, 'Send an Idempotency-Key of 8 to 100 letters, digits, - or _.');

export const myApplicationsQuery = cursorPaginationQuery.extend({
  status: z.enum(APPLICATION_STATUSES).optional(),
});
export type MyApplicationsQuery = z.infer<typeof myApplicationsQuery>;

export const applicationEventSchema = z.object({
  event: z.string(),
  fromStatus: z.enum(APPLICATION_STATUSES).nullable(),
  toStatus: z.enum(APPLICATION_STATUSES),
  note: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

/** One application as its student sees it. */
export const myApplicationSchema = z.object({
  id: z.string(),
  status: z.enum(APPLICATION_STATUSES),
  appliedAt: z.iso.datetime(),
  withdrawnAt: z.iso.datetime().nullable(),
  drive: z.object({
    id: z.string(),
    title: z.string(),
    company: z.object({ id: z.string(), name: z.string() }),
    status: z.enum(DRIVE_STATUSES),
    registrationClosesAt: z.iso.datetime().nullable(),
  }),
  jobProfile: z.object({
    id: z.string(),
    title: z.string(),
    ctcPaise: z.int().nullable(),
    stipendPaise: z.int().nullable(),
  }),
  /** Oldest first. */
  events: z.array(applicationEventSchema),
  /** The drive's rounds in order, with the student's outcome in each so far. */
  rounds: z.array(
    z.object({
      id: z.string(),
      sequence: z.int(),
      name: z.string(),
      isFinal: z.boolean(),
      outcome: z.enum(ROUND_OUTCOMES).nullable(),
    }),
  ),
  /** Still APPLIED and registration still open. */
  canWithdraw: z.boolean(),
});
export type MyApplicationDto = z.infer<typeof myApplicationSchema>;

/** Body of a NOT_ELIGIBLE error. */
export const notEligibleDetailsSchema = z.object({ reasons: z.array(eligibilityReasonSchema) });
