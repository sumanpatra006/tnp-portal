import { z } from 'zod';
import { unknownMergeFields } from '../domain/company-email.js';
import { idSchema } from './common.js';

/** The email T&P sends to some of a drive's company contacts. */
export const sendCompanyEmailSchema = z
  .object({
    contactIds: z.array(idSchema).min(1, 'Choose at least one contact.').max(20),
    // One line: a line break in a subject could forge extra mail headers.
    subject: z
      .string()
      .trim()
      .min(1, 'Write a subject.')
      .max(200)
      .regex(/^[^\r\n]+$/, 'The subject must be one line.'),
    body: z.string().trim().min(1, 'Write the message.').max(5000),
  })
  .strict()
  .superRefine((v, ctx) => {
    for (const field of ['subject', 'body'] as const) {
      const unknown = unknownMergeFields(v[field]);
      if (unknown.length > 0) {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: `Unknown field ${unknown.map((n) => `{${n}}`).join(', ')}. Use {companyName} or {driveTitle}.`,
        });
      }
    }
  });
export type SendCompanyEmailInput = z.infer<typeof sendCompanyEmailSchema>;

export const sendCompanyEmailResultSchema = z.object({ queued: z.int() });
export type SendCompanyEmailResult = z.infer<typeof sendCompanyEmailResultSchema>;
