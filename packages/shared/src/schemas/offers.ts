import { z } from 'zod';
import { ACCEPT_PROBLEMS } from '../domain/offer.js';
import { OFFER_STATUSES } from '../statuses.js';
import { storageKeySchema } from './files.js';

const paise = z.int().min(0).max(1_000_000_000_000, 'That is too large.').nullable().optional();

export const issueOfferSchema = z
  .object({
    /** Annual CTC. */
    ctcPaise: paise,
    /** Monthly stipend. */
    stipendPaise: paise,
    joiningDate: z.iso.date().nullable().optional(),
    /** A checked OFFER_LETTER upload. */
    offerLetterKey: storageKeySchema.nullable().optional(),
    acceptBy: z.iso.datetime({ offset: true }),
  })
  .strict()
  .refine((v) => v.ctcPaise != null || v.stipendPaise != null, {
    path: ['ctcPaise'],
    message: 'Give the CTC, the stipend, or both.',
  });
export type IssueOfferInput = z.infer<typeof issueOfferSchema>;

const offerCore = {
  id: z.string(),
  applicationId: z.string(),
  status: z.enum(OFFER_STATUSES),
  ctcPaise: z.int().nullable(),
  stipendPaise: z.int().nullable(),
  joiningDate: z.iso.date().nullable(),
  acceptBy: z.iso.datetime(),
  respondedAt: z.iso.datetime().nullable(),
  hasLetter: z.boolean(),
  createdAt: z.iso.datetime(),
};

/** An offer as T&P sees it. */
export const offerSchema = z.object(offerCore);
export type OfferDto = z.infer<typeof offerSchema>;

/** An offer as its student sees it, with what accepting it would do. */
export const myOfferSchema = z.object({
  ...offerCore,
  drive: z.object({
    id: z.string(),
    title: z.string(),
    company: z.object({ id: z.string(), name: z.string() }),
  }),
  jobProfile: z.object({ id: z.string(), title: z.string() }),
  /** A 10-minute link to the letter, on the single-offer view. */
  letterUrl: z.string().nullable(),
  ifAccepted: z.object({
    /** Why the placement policy stops this acceptance, if it does. */
    blockedBy: z.enum(ACCEPT_PROBLEMS).nullable(),
    /** How many other open applications accepting withdraws. */
    withdraws: z.int(),
  }),
});
export type MyOfferDto = z.infer<typeof myOfferSchema>;

/** The scheduled job that expires offers past their accept-by time. */
export const OFFER_JOB_NAMES = { expire: 'expire-offers' } as const;
