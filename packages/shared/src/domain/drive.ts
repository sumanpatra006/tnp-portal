import type { DriveStatus, DriveType } from '../schemas/drives.js';

export const DRIVE_EVENTS = [
  'PUBLISH',
  /** Registration opens: on schedule, or early by hand. */
  'OPEN',
  /** Registration closes: on schedule, or early by hand. */
  'CLOSE',
  'START',
  'DECLARE_RESULTS',
  'CLOSE_DRIVE',
  'CANCEL',
] as const;
export type DriveEventName = (typeof DRIVE_EVENTS)[number];

const TRANSITIONS: Record<DriveStatus, Partial<Record<DriveEventName, DriveStatus>>> = {
  DRAFT: { PUBLISH: 'PUBLISHED', CANCEL: 'CANCELLED' },
  PUBLISHED: { OPEN: 'REGISTRATION_OPEN', CANCEL: 'CANCELLED' },
  REGISTRATION_OPEN: { CLOSE: 'REGISTRATION_CLOSED', CANCEL: 'CANCELLED' },
  REGISTRATION_CLOSED: { START: 'IN_PROGRESS' },
  IN_PROGRESS: { DECLARE_RESULTS: 'RESULTS_DECLARED' },
  RESULTS_DECLARED: { CLOSE_DRIVE: 'CLOSED' },
  CLOSED: {},
  CANCELLED: {},
};

/** Pure: the status `event` moves a drive to, or null when it is not allowed from `status`. */
export function driveTransition(status: DriveStatus, event: DriveEventName): DriveStatus | null {
  return TRANSITIONS[status][event] ?? null;
}

/** Statuses in which the registration dates may still change (and are rescheduled). */
export const SCHEDULE_EDITABLE: ReadonlySet<DriveStatus> = new Set([
  'PUBLISHED',
  'REGISTRATION_OPEN',
]);

export const PUBLISH_PROBLEMS = [
  'DESCRIPTION_MISSING',
  'NO_JOB_PROFILE',
  'CTC_MISSING',
  'DATES_MISSING',
  'CLOSES_BEFORE_OPENS',
  'CLOSES_IN_PAST',
] as const;
export type PublishProblem = (typeof PUBLISH_PROBLEMS)[number];

export type PublishCheckInput = {
  type: DriveType;
  description: string | null;
  jobProfiles: readonly { ctcPaise: number | null }[];
  registrationOpensAt: string | null;
  registrationClosesAt: string | null;
};

/** Pure: what stops a draft from being published; empty when it can be. */
export function publishProblems(d: PublishCheckInput, now: Date): PublishProblem[] {
  const problems: PublishProblem[] = [];
  if (!d.description?.trim()) problems.push('DESCRIPTION_MISSING');
  if (d.jobProfiles.length === 0) problems.push('NO_JOB_PROFILE');
  else if (d.type === 'FULL_TIME' && d.jobProfiles.some((p) => p.ctcPaise === null)) {
    problems.push('CTC_MISSING');
  }
  if (!d.registrationOpensAt || !d.registrationClosesAt) {
    problems.push('DATES_MISSING');
  } else {
    const closes = Date.parse(d.registrationClosesAt);
    if (closes <= Date.parse(d.registrationOpensAt)) problems.push('CLOSES_BEFORE_OPENS');
    if (closes <= now.getTime()) problems.push('CLOSES_IN_PAST');
  }
  return problems;
}

/** The drive's CTC for placement tiers: its best-paid role, or 0 when none has a CTC. */
export const driveCtcPaise = (jobProfiles: readonly { ctcPaise: number | null }[]) =>
  Math.max(0, ...jobProfiles.map((p) => p.ctcPaise ?? 0));
