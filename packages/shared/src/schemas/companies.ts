import { z } from 'zod';
import { cursorPaginationQuery, emailSchema, idSchema } from './common.js';

const text = (max: number) =>
  z.string().trim().min(1, 'Fill this in.').max(max, `Use at most ${max} characters.`);
const optionalText = (max: number) =>
  z.string().trim().max(max, `Use at most ${max} characters.`).nullable().optional();

export const companyInputSchema = z
  .object({
    name: text(120),
    industry: optionalText(80),
    website: z
      .url({ protocol: /^https?$/, error: 'Enter a full link starting with https://' })
      .max(300)
      .nullable()
      .optional(),
    description: optionalText(2000),
    /** T&P's private notes. */
    notes: optionalText(4000),
  })
  .strict();
export type CompanyInput = z.infer<typeof companyInputSchema>;

export const updateCompanySchema = companyInputSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Send at least one field to change.');
export type UpdateCompanyInput = z.infer<typeof updateCompanySchema>;

export const contactInputSchema = z
  .object({
    name: text(100),
    designation: optionalText(100),
    email: emailSchema,
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9][0-9 -]{6,18}[0-9]$/, 'Enter a phone number, like +91 98765 43210.')
      .nullable()
      .optional(),
    /** The contact T&P writes to first; setting it clears it on the others. */
    isPrimary: z.boolean().default(false),
  })
  .strict();
export type ContactInput = z.infer<typeof contactInputSchema>;

export const companyQuery = cursorPaginationQuery.extend({
  /** Part of the company name, any case. */
  q: z.string().trim().min(1).max(100).optional(),
});
export type CompanyQuery = z.infer<typeof companyQuery>;

export const companyParams = z.object({ id: idSchema });
export const contactParams = z.object({ id: idSchema, contactId: idSchema });

// ───────── Responses ─────────

export const companyContactSchema = z.object({
  id: z.string(),
  name: z.string(),
  designation: z.string().nullable(),
  email: z.string(),
  phone: z.string().nullable(),
  isPrimary: z.boolean(),
});
export type CompanyContactDto = z.infer<typeof companyContactSchema>;

export const companyListItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  industry: z.string().nullable(),
  website: z.string().nullable(),
  contactCount: z.int(),
  primaryContact: companyContactSchema.nullable(),
  updatedAt: z.iso.datetime(),
});
export type CompanyListItem = z.infer<typeof companyListItemSchema>;

export const companySchema = z.object({
  id: z.string(),
  name: z.string(),
  industry: z.string().nullable(),
  website: z.string().nullable(),
  description: z.string().nullable(),
  notes: z.string().nullable(),
  contacts: z.array(companyContactSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type CompanyDto = z.infer<typeof companySchema>;
