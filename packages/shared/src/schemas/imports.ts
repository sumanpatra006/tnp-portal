import { z } from 'zod';
import { emailSchema } from './common.js';

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
/** How many row errors the import page lists; the error report has them all. */
export const IMPORT_ERROR_PREVIEW = 50;

export const IMPORT_STATUSES = [
  'UPLOADED',
  'VALIDATING',
  'PREVIEW_READY',
  'IMPORTING',
  'DONE',
  'FAILED',
] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

/** The student list's columns, in template order. */
export const ALLOWLIST_COLUMNS = [
  'reg_no',
  'name',
  'email',
  'department_code',
  'graduation_year',
] as const;

/** Graduation years more than this far from the current year are refused as typos. */
const YEAR_WINDOW = 6;

/** One row of the student list. Department codes are checked against the college separately. */
export const allowlistRowSchema = (currentYear: number) =>
  z.object({
    reg_no: z
      .string()
      .trim()
      .min(1, 'Enter the registration number.')
      .max(50, 'A registration number is at most 50 characters.'),
    name: z.string().trim().min(1, 'Enter the name.').max(100, 'Use at most 100 characters.'),
    email: emailSchema,
    department_code: z
      .string()
      .trim()
      .toUpperCase()
      .min(1, 'Enter the department code.')
      .max(20, 'A department code is at most 20 characters.'),
    graduation_year: z
      .string()
      .trim()
      .regex(/^\d{4}$/, 'Enter a 4-digit year, like 2027.')
      .transform(Number)
      .refine(
        (year) => Math.abs(year - currentYear) <= YEAR_WINDOW,
        `Use a year between ${currentYear - YEAR_WINDOW} and ${currentYear + YEAR_WINDOW}.`,
      ),
  });
export type AllowlistRow = z.output<ReturnType<typeof allowlistRowSchema>>;

export const importRowErrorSchema = z.object({
  /** 1-based line in the file; the header is line 1. */
  line: z.number().int(),
  field: z.string(),
  message: z.string(),
});
export type ImportRowError = z.infer<typeof importRowErrorSchema>;

export const importJobSchema = z.object({
  id: z.string(),
  status: z.enum(IMPORT_STATUSES),
  totalRows: z.number().int().nullable(),
  validRows: z.number().int().nullable(),
  errorRows: z.number().int().nullable(),
  errors: z.array(importRowErrorSchema),
  hasErrorReport: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type ImportJobDto = z.infer<typeof importJobSchema>;

/** What the API puts on the import queue; the worker validates it again. */
export const importJobPayloadSchema = z.object({
  importJobId: z.string().min(1),
  institutionId: z.string().min(1),
});
export type ImportJobPayload = z.infer<typeof importJobPayloadSchema>;

export const IMPORT_JOB_NAMES = { validate: 'validate', confirm: 'confirm' } as const;
