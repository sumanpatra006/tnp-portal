import type {
  CalendarKind,
  DriveStatus,
  DriveType,
  EligibilityReasonCode,
  PublishProblem,
} from '@tnp/shared';

// Plain constants (labels.test.ts keeps them equal to @tnp/shared), so list pages do not load zod.

export const DRIVE_STATUS_LABEL: Record<DriveStatus, string> = {
  DRAFT: 'Draft',
  PUBLISHED: 'Published',
  REGISTRATION_OPEN: 'Registration open',
  REGISTRATION_CLOSED: 'Registration closed',
  IN_PROGRESS: 'Rounds in progress',
  RESULTS_DECLARED: 'Results declared',
  CLOSED: 'Closed',
  CANCELLED: 'Cancelled',
};

export const DRIVE_TYPE_LABEL: Record<DriveType, string> = {
  FULL_TIME: 'Full-time',
  INTERNSHIP: 'Internship',
  INTERNSHIP_WITH_PPO: 'Internship with PPO',
};

export const DRIVE_MODE_LABEL = {
  ON_CAMPUS: 'On campus',
  OFF_CAMPUS: 'Off campus',
  VIRTUAL: 'Virtual',
} as const;
export type DriveMode = keyof typeof DRIVE_MODE_LABEL;

export const ROUND_TYPE_LABEL = {
  APTITUDE: 'Aptitude test',
  CODING: 'Coding test',
  GROUP_DISCUSSION: 'Group discussion',
  TECHNICAL: 'Technical interview',
  HR: 'HR interview',
  OTHER: 'Other',
} as const;
export type RoundType = keyof typeof ROUND_TYPE_LABEL;

/** Why students fail a rule, as T&P reads it in the eligible-count breakdown. */
export const REASON_LABEL: Record<EligibilityReasonCode, string> = {
  CGPA_MISSING: 'No CGPA in the profile',
  CGPA_TOO_LOW: 'CGPA below the minimum',
  TENTH_MISSING: 'No 10th percentage',
  TENTH_TOO_LOW: '10th below the minimum',
  TWELFTH_OR_DIPLOMA_MISSING: 'No 12th or diploma percentage',
  TWELFTH_TOO_LOW: '12th below the minimum',
  DIPLOMA_TOO_LOW: 'Diploma below the minimum',
  TOO_MANY_ACTIVE_BACKLOGS: 'Too many active backlogs',
  TOO_MANY_BACKLOGS: 'Too many backlogs in total',
  DEPARTMENT_NOT_ALLOWED: 'Department not included',
  BATCH_NOT_ALLOWED: 'Batch not included',
  GENDER_NOT_ALLOWED: 'Gender not included',
  TOO_MANY_GAP_YEARS: 'Too many gap years',
  OPTED_OUT: 'Opted out of placements',
  OFFER_LIMIT_REACHED: 'Offer limit reached',
  ALREADY_PLACED: 'Already placed',
  TIER_NOT_HIGHER: 'Placed, and this drive is not a higher tier',
};

/** What stops a draft from being published, and where to fix it. */
export const PUBLISH_PROBLEM_LABEL: Record<PublishProblem, { text: string; step: number }> = {
  DESCRIPTION_MISSING: { text: 'Add the job description.', step: 0 },
  NO_JOB_PROFILE: { text: 'Add at least one role.', step: 1 },
  CTC_MISSING: { text: 'Give every full-time role its CTC.', step: 1 },
  DATES_MISSING: { text: 'Set when registration opens and closes.', step: 3 },
  CLOSES_BEFORE_OPENS: { text: 'Registration has to close after it opens.', step: 3 },
  CLOSES_IN_PAST: { text: 'Registration closes in the past. Choose a later time.', step: 3 },
};

export const CALENDAR_KIND_LABEL: Record<CalendarKind, string> = {
  REGISTRATION_OPENS: 'Registration opens',
  REGISTRATION_CLOSES: 'Registration closes',
  ROUND: 'Round',
};

/** Dates and times in India, as T&P reads them: "2 Dec 2026, 10:00 am". */
export const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
