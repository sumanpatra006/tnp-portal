import type { ApplicationStatus } from '../statuses.js';

export const APPLICATION_EVENTS = [
  'APPLY',
  /** The student withdraws before registration closes. */
  'WITHDRAW',
  /** The placement policy withdraws it when the student accepts another offer. */
  'AUTO_WITHDRAW',
  'SHORTLIST',
  'START_ROUNDS',
  /** The student qualified the final round. */
  'SELECT',
  'REJECT',
] as const;
export type ApplicationEventName = (typeof APPLICATION_EVENTS)[number];

const TRANSITIONS: Record<
  ApplicationStatus,
  Partial<Record<ApplicationEventName, ApplicationStatus>>
> = {
  APPLIED: {
    WITHDRAW: 'WITHDRAWN',
    AUTO_WITHDRAW: 'WITHDRAWN',
    SHORTLIST: 'SHORTLISTED',
    REJECT: 'REJECTED',
  },
  SHORTLISTED: { START_ROUNDS: 'IN_ROUNDS', REJECT: 'REJECTED', AUTO_WITHDRAW: 'WITHDRAWN' },
  IN_ROUNDS: { SELECT: 'SELECTED', REJECT: 'REJECTED', AUTO_WITHDRAW: 'WITHDRAWN' },
  SELECTED: {},
  REJECTED: {},
  WITHDRAWN: {},
};

/** Pure: the status `event` moves an application to, or null when it is not allowed. */
export function applicationTransition(
  status: ApplicationStatus,
  event: ApplicationEventName,
): ApplicationStatus | null {
  return TRANSITIONS[status][event] ?? null;
}

/** Applications still in the running: they count toward a drive and can still move on. */
export const OPEN_APPLICATION_STATUSES: readonly ApplicationStatus[] = [
  'APPLIED',
  'SHORTLISTED',
  'IN_ROUNDS',
];
