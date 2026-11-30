import { z } from 'zod';
import { idSchema } from './common.js';

/**
 * What an export is about. All but `students` are the applications of one drive, narrowed by
 * where the applicant has reached:
 * - `applicants`: everyone who applied and has not withdrawn.
 * - `interested`: applied, not screened yet.
 * - `shortlisted`: through the shortlist, in the rounds.
 * - `selected`: picked by the company.
 * - `students`: the college's students, with no drive involved.
 */
export const EXPORT_TYPES = [
  'applicants',
  'interested',
  'shortlisted',
  'selected',
  'students',
] as const;
export type ExportType = (typeof EXPORT_TYPES)[number];

/** `zip` is the applicants' resumes as they were when they applied, not a sheet. */
export const EXPORT_FORMATS = ['csv', 'xlsx', 'zip'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const EXPORT_STATUSES = ['QUEUED', 'BUILDING', 'READY', 'FAILED'] as const;
export type ExportStatus = (typeof EXPORT_STATUSES)[number];

/** Columns taken from the student. */
export const STUDENT_COLUMNS = [
  'regNo',
  'name',
  'email',
  'phone',
  'department',
  'graduationYear',
  'cgpa',
  'activeBacklogs',
  'totalBacklogs',
  'gender',
  'placementStatus',
  'verificationStatus',
] as const;

/** Columns that exist only when the export is about a drive's applications. */
export const APPLICATION_COLUMNS = ['applicationStatus', 'appliedAt', 'jobProfile', 'ctc'] as const;

export const EXPORT_COLUMNS = [...STUDENT_COLUMNS, ...APPLICATION_COLUMNS] as const;
export type ExportColumn = (typeof EXPORT_COLUMNS)[number];

/** Column headings, so the API and the export dialog name them the same way. */
export const EXPORT_COLUMN_LABELS: Record<ExportColumn, string> = {
  regNo: 'Registration number',
  name: 'Name',
  email: 'Email',
  phone: 'Phone',
  department: 'Department',
  graduationYear: 'Batch',
  cgpa: 'CGPA',
  activeBacklogs: 'Active backlogs',
  totalBacklogs: 'Total backlogs',
  gender: 'Gender',
  placementStatus: 'Placement status',
  verificationStatus: 'Verification status',
  applicationStatus: 'Application status',
  appliedAt: 'Applied on',
  jobProfile: 'Role',
  ctc: 'CTC',
};

/**
 * Personal data. These columns are blanked unless the officer opts in, under CLAUDE.md §9 and
 * the DPDP Act: a list sent to a company should not carry contact details by default.
 */
export const PII_COLUMNS: readonly ExportColumn[] = ['email', 'phone'];
export const isPiiColumn = (column: ExportColumn) => PII_COLUMNS.includes(column);

/** What a masked PII cell says, so a reader can tell it was withheld rather than missing. */
export const PII_MASK = '(hidden)';

/** A drive is what every type but `students` is about. */
const needsDrive = (type: ExportType) => type !== 'students';

export const createExportSchema = z
  .object({
    type: z.enum(EXPORT_TYPES),
    format: z.enum(EXPORT_FORMATS),
    driveId: idSchema.optional(),
    /** In the order they should appear. Ignored for `zip`, which has no columns. */
    columns: z.array(z.enum(EXPORT_COLUMNS)).min(1).max(EXPORT_COLUMNS.length).optional(),
    includePii: z.boolean().default(false),
    departmentId: idSchema.optional(),
    graduationYear: z.number().int().min(1950).max(2100).optional(),
  })
  .strict()
  .refine((v) => !needsDrive(v.type) || v.driveId !== undefined, {
    path: ['driveId'],
    message: 'Choose the drive this export is about.',
  })
  .refine((v) => v.format !== 'zip' || needsDrive(v.type), {
    path: ['format'],
    message: 'A resume ZIP is about a drive’s applicants.',
  })
  .refine((v) => v.format === 'zip' || (v.columns?.length ?? 0) > 0, {
    path: ['columns'],
    message: 'Choose at least one column.',
  })
  .superRefine((v, ctx) => {
    // Drive columns on a student list would every one of them be empty.
    if (v.type !== 'students') return;
    for (const column of v.columns ?? []) {
      if ((APPLICATION_COLUMNS as readonly string[]).includes(column)) {
        ctx.addIssue({
          code: 'custom',
          path: ['columns'],
          message: `${EXPORT_COLUMN_LABELS[column]} belongs to a drive’s applicants.`,
        });
      }
    }
  });
export type CreateExportInput = z.input<typeof createExportSchema>;
export type CreateExportBody = z.output<typeof createExportSchema>;

export const exportJobSchema = z.object({
  id: z.string(),
  type: z.enum(EXPORT_TYPES),
  format: z.enum(EXPORT_FORMATS),
  status: z.enum(EXPORT_STATUSES),
  columns: z.array(z.string()),
  includePii: z.boolean(),
  driveTitle: z.string().nullable(),
  rowCount: z.int().nullable(),
  fileName: z.string().nullable(),
  failureReason: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type ExportJobDto = z.infer<typeof exportJobSchema>;

/** What the API puts on the export queue; the worker validates it again. */
export const exportJobPayloadSchema = z.object({
  exportJobId: z.string().min(1),
  institutionId: z.string().min(1),
});
export type ExportJobPayload = z.infer<typeof exportJobPayloadSchema>;

export const EXPORT_JOB_NAMES = { build: 'build' } as const;
