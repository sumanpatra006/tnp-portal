import { z } from 'zod';
import { APPLICATION_STATUSES, ROUND_OUTCOMES } from '../statuses.js';
import { cursorPaginationQuery, idSchema } from './common.js';

const remarks = z.string().trim().max(500, 'Use at most 500 characters.').nullable().optional();

/** One outcome for many applicants of a round. */
export const roundResultsInputSchema = z
  .object({
    applicationIds: z.array(idSchema).min(1, 'Choose at least one applicant.').max(500),
    outcome: z.enum(ROUND_OUTCOMES),
    remarks,
  })
  .strict();
export type RoundResultsInput = z.infer<typeof roundResultsInputSchema>;

export const roundResultsResponseSchema = z.object({
  recorded: z.array(z.string()),
  /** Applicants left as they were, and why. */
  skipped: z.array(z.object({ id: z.string(), reason: z.string() })),
});
export type RoundResultsResponse = z.infer<typeof roundResultsResponseSchema>;

export const driveApplicationsQuery = cursorPaginationQuery.extend({
  limit: z.coerce.number().int().min(1).max(500).default(50),
  /** Applicants waiting on this round, or with a result in it. */
  roundId: idSchema.optional(),
  status: z.enum(APPLICATION_STATUSES).optional(),
});
export type DriveApplicationsQuery = z.infer<typeof driveApplicationsQuery>;

export const roundResultSchema = z.object({
  roundId: z.string(),
  outcome: z.enum(ROUND_OUTCOMES),
  remarks: z.string().nullable(),
});

export const driveApplicantSchema = z.object({
  id: z.string(),
  status: z.enum(APPLICATION_STATUSES),
  appliedAt: z.iso.datetime(),
  student: z.object({
    id: z.string(),
    name: z.string(),
    regNo: z.string(),
    departmentCode: z.string(),
    cgpa: z.number().nullable(),
  }),
  jobProfile: z.object({ id: z.string(), title: z.string() }),
  results: z.array(roundResultSchema),
  /** The round the applicant is waiting on, if any. */
  currentRoundId: z.string().nullable(),
});
export type DriveApplicant = z.infer<typeof driveApplicantSchema>;

export const roundSummarySchema = z.object({
  id: z.string(),
  sequence: z.int(),
  name: z.string(),
  isFinal: z.boolean(),
  /** Applicants waiting on this round. */
  waiting: z.int(),
  qualified: z.int(),
  /** Rejected or absent. */
  out: z.int(),
});

export const driveApplicantsSchema = z.object({
  data: z.array(driveApplicantSchema),
  nextCursor: z.string().nullable(),
  rounds: z.array(roundSummarySchema),
  total: z.int(),
});
export type DriveApplicantsDto = z.infer<typeof driveApplicantsSchema>;

/** Round-result CSV: one row per applicant, by registration number. */
export const ROUND_RESULT_COLUMNS = ['reg_no', 'outcome', 'remarks'] as const;

export const roundResultRowSchema = z.object({
  reg_no: z.string().trim().min(1, 'Enter the registration number.').max(40),
  outcome: z
    .string()
    .trim()
    .toUpperCase()
    .pipe(z.enum(ROUND_OUTCOMES, 'Use QUALIFIED, REJECTED or ABSENT.')),
  remarks: z
    .string()
    .trim()
    .max(500, 'Use at most 500 characters.')
    .optional()
    .transform((v) => v || null),
});
export type RoundResultRow = z.output<typeof roundResultRowSchema>;
