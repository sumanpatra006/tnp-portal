import { z } from 'zod';
import { idSchema } from './common.js';
import { storageKeySchema } from './files.js';

// Must match the Prisma enums in @tnp/db.
export const GENDERS = ['MALE', 'FEMALE', 'OTHER', 'UNDISCLOSED'] as const;
export const VERIFICATION_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'VERIFIED',
  'CHANGES_REQUESTED',
] as const;
export const DOC_STATUSES = ['PENDING', 'VERIFIED', 'REJECTED'] as const;
export const PLACEMENT_STATUSES = ['UNPLACED', 'PLACED', 'OPTED_OUT'] as const;
export const ACADEMIC_LEVELS = ['TENTH', 'TWELFTH', 'DIPLOMA', 'UG_SEMESTER'] as const;
export const SCORE_TYPES = ['PERCENTAGE', 'CGPA', 'SGPA'] as const;
export const DOC_TYPES = [
  'TENTH_MARKSHEET',
  'TWELFTH_MARKSHEET',
  'DIPLOMA_MARKSHEET',
  'SEMESTER_MARKSHEET',
  'IDENTITY_CARD',
  'CERTIFICATE',
  'PROFILE_PHOTO',
  'OTHER',
] as const;
export const EXP_TYPES = ['INTERNSHIP', 'APPRENTICESHIP', 'JOB'] as const;
export const ACTIVITY_KINDS = [
  'POSITION_OF_RESPONSIBILITY',
  'EXTRACURRICULAR',
  'ACHIEVEMENT',
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];
export type AcademicLevel = (typeof ACADEMIC_LEVELS)[number];
export type DocType = (typeof DOC_TYPES)[number];
export type DocStatus = (typeof DOC_STATUSES)[number];

/** Profile fields T&P checks; once the profile is VERIFIED they change only by change request. */
export const LOCKED_PROFILE_FIELDS = [
  'gender',
  'dateOfBirth',
  'cgpa',
  'activeBacklogs',
  'totalBacklogs',
  'gapYears',
] as const;

/** The highest semester number accepted (five-year integrated programmes). */
export const MAX_SEMESTER = 10;

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const webUrl = z
  .url({ protocol: /^https?$/, error: 'Enter a full link starting with https://' })
  .max(300);
const isoDate = z.iso.date();
const tags = (maxItems: number) =>
  z
    .array(text(40))
    .max(maxItems)
    .transform((items) => [...new Map(items.map((t) => [t.toLowerCase(), t])).values()]);
const gpa = z.number().min(0).max(10).multipleOf(0.01);

/** An Indian mobile number, stored as +91 and 10 digits; spaces, dashes and a leading 0 are fine. */
export const indianMobileSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .pipe(
    z
      .string()
      .regex(/^(?:\+91|0)?[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number, like 98765 43210.'),
  )
  .transform((v) => `+91${v.slice(-10)}`);

const endNotBeforeStart = (
  v: { startDate?: string | null; endDate?: string | null },
  ctx: z.core.$RefinementCtx,
) => {
  if (v.startDate && v.endDate && v.endDate < v.startDate) {
    ctx.addIssue({
      code: 'custom',
      path: ['endDate'],
      message: 'The end date is before the start.',
    });
  }
};

/** Every editable profile field; requests send any subset. */
export const profileFieldsSchema = z.object({
  gender: z.enum(GENDERS).nullable(),
  dateOfBirth: isoDate.nullable(),
  /** A checked PROFILE_PHOTO upload of the student's own. */
  photoKey: storageKeySchema.nullable(),
  cgpa: gpa.nullable(),
  activeBacklogs: z.int().min(0).max(50),
  totalBacklogs: z.int().min(0).max(100),
  gapYears: z.int().min(0).max(10),
  phone: indianMobileSchema.nullable(),
  skillLanguages: tags(20),
  skillFrameworks: tags(20),
  skillTools: tags(20),
  skillLibraries: tags(20),
  /** Skills in no group; the resume lists them as "Other". */
  skills: tags(30),
  linkedinUrl: webUrl.nullable(),
  githubUrl: webUrl.nullable(),
  portfolioUrl: webUrl.nullable(),
});

const notEmpty = (v: object) => Object.keys(v).length > 0;

export const updateProfileSchema = profileFieldsSchema
  .partial()
  .refine(notEmpty, 'Send at least one field to change.');
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const academicRecordInputSchema = z
  .object({
    level: z.enum(ACADEMIC_LEVELS),
    /** 1 and up for UG_SEMESTER; 0 for every other level. */
    semester: z.int().min(0).max(MAX_SEMESTER).default(0),
    scoreType: z.enum(SCORE_TYPES),
    score: z.number().min(0).max(100).multipleOf(0.01),
    board: optionalText(120),
    passingYear: z.int().min(1990).max(2100),
    documentId: idSchema.nullable().optional(),
  })
  .superRefine((v, ctx) => {
    const semesterLevel = v.level === 'UG_SEMESTER';
    if (semesterLevel !== v.semester > 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['semester'],
        message: semesterLevel ? 'Choose the semester.' : 'Only semester results have a semester.',
      });
    }
    // School and diploma results are percentages: drive eligibility compares them as such.
    if (v.scoreType !== (semesterLevel ? 'SGPA' : 'PERCENTAGE')) {
      ctx.addIssue({
        code: 'custom',
        path: ['scoreType'],
        message: semesterLevel ? 'Semester results are SGPA.' : 'Enter the result as a percentage.',
      });
    }
    if (v.scoreType !== 'PERCENTAGE' && v.score > 10) {
      ctx.addIssue({ code: 'custom', path: ['score'], message: 'A grade point is at most 10.' });
    }
  });
export type AcademicRecordInput = z.infer<typeof academicRecordInputSchema>;

export const attachDocumentSchema = z
  .object({
    /** A checked STUDENT_DOCUMENT upload of the student's own. */
    storageKey: storageKeySchema,
    type: z.enum(DOC_TYPES).exclude(['PROFILE_PHOTO']),
    semester: z.int().min(1).max(MAX_SEMESTER).nullable().optional(),
  })
  .superRefine((v, ctx) => {
    if ((v.type === 'SEMESTER_MARKSHEET') !== Boolean(v.semester)) {
      ctx.addIssue({
        code: 'custom',
        path: ['semester'],
        message:
          v.type === 'SEMESTER_MARKSHEET'
            ? 'Choose the semester.'
            : 'Only semester marksheets have a semester.',
      });
    }
  });
export type AttachDocumentInput = z.infer<typeof attachDocumentSchema>;

export const experienceInputSchema = z
  .object({
    type: z.enum(EXP_TYPES),
    title: text(100),
    organisation: text(120),
    /** City, or "Remote". */
    location: optionalText(80),
    /** One point per line; each line becomes a bullet on the resume. */
    description: optionalText(2000),
    startDate: isoDate,
    endDate: isoDate.nullable().optional(),
    technologies: tags(20).default([]),
  })
  .superRefine(endNotBeforeStart);
export type ExperienceInput = z.infer<typeof experienceInputSchema>;

export const projectInputSchema = z
  .object({
    title: text(120),
    description: optionalText(2000),
    techStack: tags(20).default([]),
    repoUrl: webUrl.nullable().optional(),
    liveUrl: webUrl.nullable().optional(),
    startDate: isoDate.nullable().optional(),
    endDate: isoDate.nullable().optional(),
  })
  .superRefine(endNotBeforeStart);
export type ProjectInput = z.infer<typeof projectInputSchema>;

export const activityInputSchema = z
  .object({
    kind: z.enum(ACTIVITY_KINDS),
    title: text(100),
    organisation: optionalText(120),
    /** One point per line; each line becomes a bullet on the resume. */
    description: optionalText(2000),
    startDate: isoDate.nullable().optional(),
    endDate: isoDate.nullable().optional(),
  })
  .superRefine(endNotBeforeStart);
export type ActivityInput = z.infer<typeof activityInputSchema>;

export const certificationInputSchema = z.object({
  name: text(120),
  issuer: text(120),
  issuedAt: isoDate.nullable().optional(),
  credentialUrl: webUrl.nullable().optional(),
  documentId: idSchema.nullable().optional(),
});
export type CertificationInput = z.infer<typeof certificationInputSchema>;

// ───────── Responses ─────────

export const academicRecordSchema = z.object({
  id: z.string(),
  level: z.enum(ACADEMIC_LEVELS),
  semester: z.int(),
  scoreType: z.enum(SCORE_TYPES),
  score: z.number(),
  board: z.string().nullable(),
  passingYear: z.int(),
  documentId: z.string().nullable(),
});

export const studentDocumentSchema = z.object({
  id: z.string(),
  type: z.enum(DOC_TYPES),
  semester: z.int().nullable(),
  storageKey: z.string(),
  fileName: z.string(),
  mimeType: z.string(),
  sizeBytes: z.int(),
  status: z.enum(DOC_STATUSES),
  rejectionReason: z.string().nullable(),
  uploadedAt: z.iso.datetime(),
});

export const experienceSchema = z.object({
  id: z.string(),
  type: z.enum(EXP_TYPES),
  title: z.string(),
  organisation: z.string(),
  location: z.string().nullable(),
  description: z.string().nullable(),
  startDate: isoDate,
  endDate: isoDate.nullable(),
  technologies: z.array(z.string()),
});

export const projectSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  techStack: z.array(z.string()),
  repoUrl: z.string().nullable(),
  liveUrl: z.string().nullable(),
  startDate: isoDate.nullable(),
  endDate: isoDate.nullable(),
});

export const activitySchema = z.object({
  id: z.string(),
  kind: z.enum(ACTIVITY_KINDS),
  title: z.string(),
  organisation: z.string().nullable(),
  description: z.string().nullable(),
  startDate: isoDate.nullable(),
  endDate: isoDate.nullable(),
});

export const certificationSchema = z.object({
  id: z.string(),
  name: z.string(),
  issuer: z.string(),
  issuedAt: isoDate.nullable(),
  credentialUrl: z.string().nullable(),
  documentId: z.string().nullable(),
});

export const CHANGE_REQUEST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;

export const changeRequestSchema = z.object({
  id: z.string(),
  /** { field: { from, to } } */
  changes: z.record(z.string(), z.object({ from: z.unknown(), to: z.unknown() })),
  reason: z.string(),
  status: z.enum(CHANGE_REQUEST_STATUSES),
  reviewNote: z.string().nullable(),
  createdAt: z.iso.datetime(),
  reviewedAt: z.iso.datetime().nullable(),
});
export type ChangeRequestDto = z.infer<typeof changeRequestSchema>;

export const PROFILE_REQUIREMENTS = [
  'TENTH',
  'TWELFTH_OR_DIPLOMA',
  'SEMESTER',
  'CGPA',
  'PHOTO',
  'TENTH_MARKSHEET',
  'TWELFTH_OR_DIPLOMA_MARKSHEET',
] as const;
export type ProfileRequirement = (typeof PROFILE_REQUIREMENTS)[number];

export const studentProfileSchema = z.object({
  id: z.string(),
  regNo: z.string(),
  name: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  department: z.object({
    id: z.string(),
    code: z.string(),
    name: z.string(),
    degreeName: z.string().nullable(),
  }),
  graduationYear: z.int(),
  gender: z.enum(GENDERS).nullable(),
  dateOfBirth: isoDate.nullable(),
  photoKey: z.string().nullable(),
  cgpa: z.number().nullable(),
  activeBacklogs: z.int(),
  totalBacklogs: z.int(),
  gapYears: z.int(),
  skillLanguages: z.array(z.string()),
  skillFrameworks: z.array(z.string()),
  skillTools: z.array(z.string()),
  skillLibraries: z.array(z.string()),
  skills: z.array(z.string()),
  linkedinUrl: z.string().nullable(),
  githubUrl: z.string().nullable(),
  portfolioUrl: z.string().nullable(),
  verificationStatus: z.enum(VERIFICATION_STATUSES),
  submittedAt: z.iso.datetime().nullable(),
  verifiedAt: z.iso.datetime().nullable(),
  /** T&P's comment while the status is CHANGES_REQUESTED. */
  reviewComment: z.string().nullable(),
  /** The student's change requests, newest first. */
  changeRequests: z.array(changeRequestSchema),
  placementStatus: z.enum(PLACEMENT_STATUSES),
  profileCompleted: z.boolean(),
  /** What still stops the profile from being complete. */
  missing: z.array(z.enum(PROFILE_REQUIREMENTS)),
  academics: z.array(academicRecordSchema),
  documents: z.array(studentDocumentSchema),
  experiences: z.array(experienceSchema),
  projects: z.array(projectSchema),
  activities: z.array(activitySchema),
  certifications: z.array(certificationSchema),
  updatedAt: z.iso.datetime(),
});
export type StudentProfileDto = z.infer<typeof studentProfileSchema>;
