import { z } from 'zod';
import { emailSchema } from './common.js';

export const LEAD_ROLES = ['TNP', 'MANAGEMENT', 'FACULTY', 'OTHER'] as const;
export type LeadRole = (typeof LEAD_ROLES)[number];

export const LEAD_SOURCES = ['contact'] as const;

const blankToUndefined = z.literal('').transform(() => undefined);

/** A demo request from the public website. */
export const createLeadSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name.').max(100, 'Use at most 100 characters.'),
  email: emailSchema,
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9][0-9 -]{6,18}[0-9]$/, 'Enter a phone number, like +91 98765 43210.')
    .optional()
    .or(blankToUndefined),
  collegeName: z
    .string()
    .trim()
    .min(2, 'Enter your college’s name.')
    .max(200, 'Use at most 200 characters.'),
  role: z.enum(LEAD_ROLES, 'Choose your role.'),
  message: z
    .string()
    .trim()
    .max(2000, 'Use at most 2,000 characters.')
    .optional()
    .or(blankToUndefined),
  source: z.enum(LEAD_SOURCES),
  /** Cloudflare Turnstile response token. */
  turnstileToken: z
    .string()
    .min(1, 'Complete the check above the button.')
    .max(2048, 'Complete the check above the button.'),
  /** Honeypot: hidden from people, so only bots fill it in. */
  website: z.string().max(200).optional(),
});
export type CreateLeadInput = z.input<typeof createLeadSchema>;
