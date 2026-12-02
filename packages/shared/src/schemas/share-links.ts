import { z } from 'zod';
import { APPLICATION_STATUSES } from '../statuses.js';
import { idSchema } from './common.js';
import { DRIVE_STATUSES } from './drives.js';

/**
 * Applicant fields a share link can hide. They are the ones that identify a student or carry
 * their marks; the department code and the progress figures are never hidden, because without
 * them the link shows a company nothing.
 */
export const SHARE_MASKABLE_FIELDS = ['name', 'regNo', 'cgpa'] as const;
export type ShareMaskableField = (typeof SHARE_MASKABLE_FIELDS)[number];

/** Masked unless the officer opts out: a company sees progress, not who is behind each row. */
export const SHARE_DEFAULT_MASKED_FIELDS: readonly ShareMaskableField[] = ['name', 'regNo'];

/** A link may live at most 30 days, so a forgotten one stops working on its own. */
export const SHARE_LINK_MAX_DAYS = 30;

const MAX_MS = SHARE_LINK_MAX_DAYS * 24 * 60 * 60_000;

export const createShareLinkSchema = z
  .object({
    expiresAt: z.iso
      .datetime()
      .refine((v) => Date.parse(v) > Date.now(), 'Choose a time in the future.')
      .refine(
        (v) => Date.parse(v) <= Date.now() + MAX_MS,
        `A share link can last at most ${SHARE_LINK_MAX_DAYS} days.`,
      ),
    maskedFields: z
      .array(z.enum(SHARE_MASKABLE_FIELDS))
      .default([...SHARE_DEFAULT_MASKED_FIELDS])
      // Order and repeats do not change what is hidden, so they are normalised away.
      .transform((fields) => SHARE_MASKABLE_FIELDS.filter((f) => fields.includes(f))),
  })
  .strict();
export type CreateShareLinkInput = z.infer<typeof createShareLinkSchema>;

export const shareLinkParams = z.object({ id: idSchema });
export const shareLinkChildParams = z.object({ id: idSchema, linkId: idSchema });
/** The raw token, never an id: 32 random bytes as base64url. */
export const shareTokenParams = z.object({ token: z.string().min(16).max(128) });

// ───────── Responses ─────────

export const shareLinkSchema = z.object({
  id: z.string(),
  driveId: z.string(),
  maskedFields: z.array(z.enum(SHARE_MASKABLE_FIELDS)),
  expiresAt: z.iso.datetime(),
  revokedAt: z.iso.datetime().nullable(),
  lastViewedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type ShareLinkDto = z.infer<typeof shareLinkSchema>;

/** The token is shown once, when the link is made; afterwards only its hash is kept. */
export const createdShareLinkSchema = z.object({
  shareLink: shareLinkSchema,
  token: z.string(),
  url: z.string(),
});
export type CreatedShareLinkDto = z.infer<typeof createdShareLinkSchema>;

export const shareLinkListSchema = z.object({ data: z.array(shareLinkSchema) });
export type ShareLinkListDto = z.infer<typeof shareLinkListSchema>;

/** A masked field is null for every applicant, so it never reaches the browser. */
export const shareApplicantSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  regNo: z.string().nullable(),
  cgpa: z.number().nullable(),
  departmentCode: z.string(),
  status: z.enum(APPLICATION_STATUSES),
  /** The round this applicant is waiting on; null once they are out or through. */
  currentRound: z.string().nullable(),
});
export type ShareApplicant = z.infer<typeof shareApplicantSchema>;

export const shareRoundSchema = z.object({
  sequence: z.int(),
  name: z.string(),
  waiting: z.int(),
  qualified: z.int(),
  out: z.int(),
});
export type ShareRound = z.infer<typeof shareRoundSchema>;

export const publicShareSchema = z.object({
  institutionName: z.string(),
  drive: z.object({
    title: z.string(),
    companyName: z.string(),
    status: z.enum(DRIVE_STATUSES),
    location: z.string().nullable(),
  }),
  rounds: z.array(shareRoundSchema),
  applicants: z.array(shareApplicantSchema),
  /** Applicants in all, which can be more than the rows sent. */
  total: z.int(),
  maskedFields: z.array(z.enum(SHARE_MASKABLE_FIELDS)),
  /** When these figures were read, so the page can say how fresh they are. */
  generatedAt: z.iso.datetime(),
});
export type PublicShareDto = z.infer<typeof publicShareSchema>;
