import type {
  AcademicLevel,
  DocType,
  ProfileRequirement,
  StudentProfileDto,
  VerificationStatus,
} from '@tnp/shared';

export const LEVEL_LABEL: Record<AcademicLevel, string> = {
  TENTH: '10th',
  TWELFTH: '12th',
  DIPLOMA: 'Diploma',
  UG_SEMESTER: 'Semester',
};

/** "10th", "Diploma", "Semester 3". */
export const resultName = (a: { level: AcademicLevel; semester: number }) =>
  a.level === 'UG_SEMESTER' ? `Semester ${a.semester}` : LEVEL_LABEL[a.level];

export const DOC_LABEL: Record<DocType, string> = {
  TENTH_MARKSHEET: '10th marksheet',
  TWELFTH_MARKSHEET: '12th marksheet',
  DIPLOMA_MARKSHEET: 'Diploma marksheet',
  SEMESTER_MARKSHEET: 'Semester marksheet',
  IDENTITY_CARD: 'College ID card',
  CERTIFICATE: 'Certificate',
  PROFILE_PHOTO: 'Photo',
  OTHER: 'Other document',
};

export const GENDER_LABEL: Record<NonNullable<StudentProfileDto['gender']>, string> = {
  MALE: 'Male',
  FEMALE: 'Female',
  OTHER: 'Other',
  UNDISCLOSED: 'Prefer not to say',
};

export const EXP_LABEL = {
  INTERNSHIP: 'Internship',
  APPRENTICESHIP: 'Apprenticeship',
  JOB: 'Job',
} as const;

export const ACTIVITY_LABEL = {
  POSITION_OF_RESPONSIBILITY: 'Position of responsibility',
  EXTRACURRICULAR: 'Extracurricular',
  ACHIEVEMENT: 'Achievement',
} as const;

export const STATUS_LABEL: Record<VerificationStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Waiting for verification',
  VERIFIED: 'Verified',
  CHANGES_REQUESTED: 'Changes requested',
};

/** Section ids, the anchors the completeness rail links to. */
export const SECTION = {
  personal: 'personal',
  photo: 'photo',
  academics: 'academics',
  documents: 'documents',
  experience: 'experience',
  projects: 'projects',
  activities: 'activities',
  certifications: 'certifications',
  skills: 'skills',
} as const;

export const REQUIREMENT: Record<ProfileRequirement, { label: string; href: string }> = {
  TENTH: { label: '10th result', href: `#${SECTION.academics}` },
  TWELFTH_OR_DIPLOMA: { label: '12th or diploma result', href: `#${SECTION.academics}` },
  SEMESTER: { label: 'At least one semester result', href: `#${SECTION.academics}` },
  CGPA: { label: 'CGPA', href: '#cgpa' },
  PHOTO: { label: 'Photo', href: `#${SECTION.photo}` },
  TENTH_MARKSHEET: { label: '10th marksheet', href: `#${SECTION.documents}` },
  TWELFTH_OR_DIPLOMA_MARKSHEET: {
    label: '12th or diploma marksheet',
    href: `#${SECTION.documents}`,
  },
};

// Lists and limits the builder needs on first load. Importing them from @tnp/shared would ship
// every schema (and zod) with the page; labels.test.ts keeps them equal to the shared ones.
export const GENDER_OPTIONS = Object.keys(GENDER_LABEL) as (keyof typeof GENDER_LABEL)[];
export const DOC_TYPE_OPTIONS = Object.keys(DOC_LABEL) as DocType[];
export const REQUIREMENTS = Object.keys(REQUIREMENT) as ProfileRequirement[];
export const UPLOAD_LIMIT_BYTES = 5 * 1024 * 1024;
export const SEMESTERS = 10;

export const formatDay = (iso: string | null) =>
  iso
    ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '';
