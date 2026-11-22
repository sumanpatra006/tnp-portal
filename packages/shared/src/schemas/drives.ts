import { z } from 'zod';
import { eligibilityRuleSchema, ELIGIBILITY_REASON_CODES } from '../domain/eligibility.js';
import { cursorPaginationQuery, idSchema } from './common.js';

// Must match the Prisma enums in @tnp/db.
export const DRIVE_TYPES = ['FULL_TIME', 'INTERNSHIP', 'INTERNSHIP_WITH_PPO'] as const;
export const DRIVE_MODES = ['ON_CAMPUS', 'OFF_CAMPUS', 'VIRTUAL'] as const;
export const DRIVE_STATUSES = [
  'DRAFT',
  'PUBLISHED',
  'REGISTRATION_OPEN',
  'REGISTRATION_CLOSED',
  'IN_PROGRESS',
  'RESULTS_DECLARED',
  'CLOSED',
  'CANCELLED',
] as const;
export const ROUND_TYPES = [
  'APTITUDE',
  'CODING',
  'GROUP_DISCUSSION',
  'TECHNICAL',
  'HR',
  'OTHER',
] as const;
export type DriveType = (typeof DRIVE_TYPES)[number];
export type DriveStatus = (typeof DRIVE_STATUSES)[number];

const text = (max: number) =>
  z.string().trim().min(1, 'Fill this in.').max(max, `Use at most ${max} characters.`);
const optionalText = (max: number) =>
  z.string().trim().max(max, `Use at most ${max} characters.`).nullable().optional();
/** Paise; the UI converts from LPA (CTC) or rupees a month (stipend). */
const paise = z.int().min(0).max(1_000_000_000_000, 'That is too large.').nullable().optional();
const instant = z.iso.datetime({ offset: true }).nullable().optional();

export const jobProfileInputSchema = z
  .object({
    title: text(100),
    /** Annual CTC, for full-time roles. */
    ctcPaise: paise,
    /** Monthly stipend, for internships. */
    stipendPaise: paise,
    openings: z
      .int('Enter a whole number.')
      .min(1, 'Use 1 or more.')
      .max(10_000, 'Use at most 10,000.')
      .nullable()
      .optional(),
  })
  .strict();
export type JobProfileInput = z.infer<typeof jobProfileInputSchema>;

/** Rounds run in list order; the last one is the final round. */
export const roundInputSchema = z
  .object({
    name: text(80),
    type: z.enum(ROUND_TYPES),
    scheduledAt: instant,
    venue: optionalText(200),
  })
  .strict();
export type RoundInput = z.infer<typeof roundInputSchema>;

const driveFields = {
  companyId: idSchema,
  title: text(120),
  /** The job description. */
  description: optionalText(10_000),
  type: z.enum(DRIVE_TYPES),
  mode: z.enum(DRIVE_MODES),
  location: optionalText(120),
  eligibility: eligibilityRuleSchema,
  registrationOpensAt: instant,
  registrationClosesAt: instant,
  externalTestLink: z
    .url({ protocol: /^https?$/, error: 'Enter a full link starting with https://' })
    .max(500)
    .nullable()
    .optional(),
  /** Replaces all of the drive's job profiles. */
  jobProfiles: z.array(jobProfileInputSchema).max(20),
  /** Replaces all of the drive's rounds. */
  rounds: z.array(roundInputSchema).max(20),
};

const closesAfterOpens = (
  v: { registrationOpensAt?: string | null; registrationClosesAt?: string | null },
  ctx: z.core.$RefinementCtx,
) => {
  if (
    v.registrationOpensAt &&
    v.registrationClosesAt &&
    Date.parse(v.registrationClosesAt) <= Date.parse(v.registrationOpensAt)
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['registrationClosesAt'],
      message: 'Registration has to close after it opens.',
    });
  }
};

export const createDriveSchema = z
  .object({
    ...driveFields,
    eligibility: driveFields.eligibility.default({}),
    jobProfiles: driveFields.jobProfiles.default([]),
    rounds: driveFields.rounds.default([]),
  })
  .strict()
  .superRefine(closesAfterOpens);
export type CreateDriveInput = z.infer<typeof createDriveSchema>;

export const updateDriveSchema = z
  .object(driveFields)
  .partial()
  .strict()
  .superRefine(closesAfterOpens)
  .refine((v) => Object.keys(v).length > 0, 'Send at least one field to change.');
export type UpdateDriveInput = z.infer<typeof updateDriveSchema>;

export const driveQuery = cursorPaginationQuery.extend({
  status: z.enum(DRIVE_STATUSES).optional(),
  companyId: idSchema.optional(),
});
export type DriveQuery = z.infer<typeof driveQuery>;

export const driveParams = z.object({ id: idSchema });

// ───────── Responses ─────────

export const jobProfileSchema = z.object({
  id: z.string(),
  title: z.string(),
  ctcPaise: z.int().nullable(),
  stipendPaise: z.int().nullable(),
  openings: z.int().nullable(),
});

export const roundSchema = z.object({
  id: z.string(),
  sequence: z.int(),
  name: z.string(),
  type: z.enum(ROUND_TYPES),
  scheduledAt: z.iso.datetime().nullable(),
  venue: z.string().nullable(),
  isFinal: z.boolean(),
});

export const driveEventSchema = z.object({
  event: z.string(),
  fromStatus: z.enum(DRIVE_STATUSES),
  toStatus: z.enum(DRIVE_STATUSES),
  /** Null when the schedule made the change. */
  actorId: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

const driveCore = {
  id: z.string(),
  title: z.string(),
  company: z.object({ id: z.string(), name: z.string() }),
  type: z.enum(DRIVE_TYPES),
  mode: z.enum(DRIVE_MODES),
  location: z.string().nullable(),
  status: z.enum(DRIVE_STATUSES),
  registrationOpensAt: z.iso.datetime().nullable(),
  registrationClosesAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
};

export const driveListItemSchema = z.object({
  ...driveCore,
  roleCount: z.int(),
  /** Highest CTC across the roles, in paise. */
  maxCtcPaise: z.int().nullable(),
});
export type DriveListItem = z.infer<typeof driveListItemSchema>;

export const driveSchema = z.object({
  ...driveCore,
  description: z.string().nullable(),
  eligibility: eligibilityRuleSchema,
  externalTestLink: z.string().nullable(),
  jobProfiles: z.array(jobProfileSchema),
  rounds: z.array(roundSchema),
  events: z.array(driveEventSchema),
  createdAt: z.iso.datetime(),
});
export type DriveDto = z.infer<typeof driveSchema>;

export const eligibleCountSchema = z.object({
  /** Verified students who pass every rule. */
  eligible: z.int(),
  /** Verified students checked. */
  total: z.int(),
  /** How many students fail each rule, most common first. */
  reasons: z.array(z.object({ code: z.enum(ELIGIBILITY_REASON_CODES), count: z.int() })),
});
export type EligibleCount = z.infer<typeof eligibleCountSchema>;

const DAY_MS = 86_400_000;
export const CALENDAR_MAX_DAYS = 62;

export const calendarQuery = z
  .object({ from: z.iso.datetime({ offset: true }), to: z.iso.datetime({ offset: true }) })
  .refine((v) => Date.parse(v.to) > Date.parse(v.from), {
    path: ['to'],
    message: 'The end has to be after the start.',
  })
  .refine((v) => Date.parse(v.to) - Date.parse(v.from) <= CALENDAR_MAX_DAYS * DAY_MS, {
    path: ['to'],
    message: `Ask for at most ${CALENDAR_MAX_DAYS} days.`,
  });
export type CalendarQuery = z.infer<typeof calendarQuery>;

export const CALENDAR_KINDS = ['REGISTRATION_OPENS', 'REGISTRATION_CLOSES', 'ROUND'] as const;
export type CalendarKind = (typeof CALENDAR_KINDS)[number];

export const calendarItemSchema = z.object({
  driveId: z.string(),
  title: z.string(),
  companyName: z.string(),
  status: z.enum(DRIVE_STATUSES),
  kind: z.enum(CALENDAR_KINDS),
  at: z.iso.datetime(),
  /** The round's name, for ROUND items. */
  roundName: z.string().nullable(),
});
export type CalendarItem = z.infer<typeof calendarItemSchema>;

// ───────── Student view ─────────

/** Drives students see: announced, or open for registration. */
export const STUDENT_VISIBLE_STATUSES = ['PUBLISHED', 'REGISTRATION_OPEN'] as const;

export const studentDriveQuery = cursorPaginationQuery.extend({
  type: z.enum(DRIVE_TYPES).optional(),
  /** Only drives the student may apply to. */
  eligible: z.stringbool().optional(),
});
export type StudentDriveQuery = z.infer<typeof studentDriveQuery>;

export const eligibilityReasonSchema = z.object({
  code: z.enum(ELIGIBILITY_REASON_CODES),
  /** Plain-language explanation for the student. */
  message: z.string(),
  params: z.record(z.string(), z.union([z.string(), z.number()])),
});

const studentDriveCore = {
  ...driveCore,
  status: z.enum(STUDENT_VISIBLE_STATUSES),
  maxCtcPaise: z.int().nullable(),
  /** Highest monthly stipend across the roles, in paise. */
  maxStipendPaise: z.int().nullable(),
  eligible: z.boolean(),
  /** Every rule the student misses; empty when eligible. */
  reasons: z.array(eligibilityReasonSchema),
};

export const studentDriveListItemSchema = z.object(studentDriveCore);
export type StudentDriveListItem = z.infer<typeof studentDriveListItemSchema>;

export const studentDriveSchema = z.object({
  ...studentDriveCore,
  description: z.string().nullable(),
  eligibility: eligibilityRuleSchema,
  jobProfiles: z.array(jobProfileSchema),
  rounds: z.array(roundSchema),
  /** The student's profile is verified; only verified students can apply. */
  profileVerified: z.boolean(),
  /** Registration is open, and the student is verified and eligible. */
  canApply: z.boolean(),
});
export type StudentDriveDto = z.infer<typeof studentDriveSchema>;

/** Job payloads on the drive queue: open or close registration at a scheduled time. */
export const DRIVE_JOB_NAMES = { open: 'drive-open', close: 'drive-close' } as const;
export const driveJobPayloadSchema = z.object({
  institutionId: idSchema,
  driveId: idSchema,
  /** The scheduled time (ms); a job whose time no longer matches the drive is stale. */
  at: z.int(),
});
export type DriveJobPayload = z.infer<typeof driveJobPayloadSchema>;
