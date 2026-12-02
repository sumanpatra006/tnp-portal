import { z } from 'zod';
import { emailSchema, idSchema } from './common.js';
import { DRIVE_STATUSES, jobProfileSchema, roundSchema } from './drives.js';
import { storageKeySchema } from './files.js';

/** A company user T&P invites; the invite email is the same one staff get. */
export const inviteRecruiterSchema = z
  .object({
    email: emailSchema,
    name: z.string().trim().min(1).max(120),
  })
  .strict();
export type InviteRecruiterInput = z.infer<typeof inviteRecruiterSchema>;

/** Who may see one drive. Sending the whole set replaces it, so removing is the same call. */
export const setDriveRecruitersSchema = z
  .object({
    userIds: z
      .array(idSchema)
      .max(20, 'A drive can be shared with at most 20 company users.')
      .transform((ids) => [...new Set(ids)]),
  })
  .strict();
export type SetDriveRecruitersInput = z.infer<typeof setDriveRecruitersSchema>;

export const recruiterParams = z.object({ id: idSchema });

// ───────── Offer submissions ─────────

/**
 * A company's own paperwork for a selected applicant. Nothing in it is required: a company may
 * confirm the offer and leave the terms and the letter to T&P. It reaches the student only once
 * T&P approves it, which is when the offer itself is issued.
 */
export const OFFER_SUBMISSION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type OfferSubmissionStatus = (typeof OFFER_SUBMISSION_STATUSES)[number];

const paise = z.int().min(0).max(1_000_000_000_000, 'That is too large.').nullable().optional();

export const submitOfferSchema = z
  .object({
    /** Annual CTC. */
    ctcPaise: paise,
    /** Monthly stipend. */
    stipendPaise: paise,
    joiningDate: z.iso.date().nullable().optional(),
    /** A checked OFFER_LETTER upload. */
    offerLetterKey: storageKeySchema.nullable().optional(),
    note: z.string().trim().max(500, 'Use at most 500 characters.').nullable().optional(),
  })
  .strict();
export type SubmitOfferInput = z.infer<typeof submitOfferSchema>;

/** T&P's answer: the terms it issues, over whatever the company sent. */
export const approveOfferSubmissionSchema = z
  .object({
    ctcPaise: paise,
    stipendPaise: paise,
    joiningDate: z.iso.date().nullable().optional(),
    acceptBy: z.iso.datetime({ offset: true }),
  })
  .strict();
export type ApproveOfferSubmissionInput = z.infer<typeof approveOfferSubmissionSchema>;

export const rejectOfferSubmissionSchema = z
  .object({ note: z.string().trim().max(500, 'Use at most 500 characters.').nullable().optional() })
  .strict();
export type RejectOfferSubmissionInput = z.infer<typeof rejectOfferSubmissionSchema>;

export const offerSubmissionSchema = z.object({
  id: z.string(),
  applicationId: z.string(),
  driveId: z.string(),
  status: z.enum(OFFER_SUBMISSION_STATUSES),
  ctcPaise: z.int().nullable(),
  stipendPaise: z.int().nullable(),
  joiningDate: z.iso.date().nullable(),
  hasLetter: z.boolean(),
  note: z.string().nullable(),
  /** Set once T&P has answered. */
  reviewNote: z.string().nullable(),
  reviewedAt: z.iso.datetime().nullable(),
  /** The offer T&P issued from it, if it was approved. */
  offerId: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type OfferSubmissionDto = z.infer<typeof offerSubmissionSchema>;

export const offerSubmissionsQuery = z
  .object({
    driveId: idSchema.optional(),
    status: z.enum(OFFER_SUBMISSION_STATUSES).optional(),
  })
  .strict();
export type OfferSubmissionsQuery = z.infer<typeof offerSubmissionsQuery>;

// ───────── The recruiter's own views ─────────

/** A drive as the company sees it: the roles, the rounds and where registration stands. */
export const recruiterDriveSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  companyName: z.string(),
  institutionName: z.string(),
  status: z.enum(DRIVE_STATUSES),
  location: z.string().nullable(),
  registrationOpensAt: z.iso.datetime().nullable(),
  registrationClosesAt: z.iso.datetime().nullable(),
  jobProfiles: z.array(jobProfileSchema),
  rounds: z.array(roundSchema),
  /** Applicants who have not withdrawn. */
  applicantCount: z.int(),
});
export type RecruiterDriveDto = z.infer<typeof recruiterDriveSchema>;

export const recruiterDrivesSchema = z.object({ data: z.array(recruiterDriveSchema) });

/** A 10-minute link to the résumé the applicant froze when they applied. */
export const recruiterResumeSchema = z.object({ url: z.string() });
