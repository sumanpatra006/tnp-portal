import type { VerificationStatus } from '../schemas/profile.js';

export const VERIFICATION_EVENTS = [
  /** The student submits, or resubmits after changes were requested. */
  'SUBMIT',
  /** T&P approves the profile. */
  'VERIFY',
  /** T&P sends it back with comments. */
  'REQUEST_CHANGES',
  /** T&P approves a change request on a locked field: the profile needs checking again. */
  'APPROVE_CHANGE',
] as const;
export type VerificationEventName = (typeof VERIFICATION_EVENTS)[number];

const TRANSITIONS: Record<
  VerificationStatus,
  Partial<Record<VerificationEventName, VerificationStatus>>
> = {
  DRAFT: { SUBMIT: 'SUBMITTED' },
  SUBMITTED: { VERIFY: 'VERIFIED', REQUEST_CHANGES: 'CHANGES_REQUESTED' },
  CHANGES_REQUESTED: { SUBMIT: 'SUBMITTED' },
  VERIFIED: { APPROVE_CHANGE: 'SUBMITTED' },
};

/** Pure: the status `event` moves a profile to, or null when it is not allowed from `status`. */
export function transition(
  status: VerificationStatus,
  event: VerificationEventName,
): VerificationStatus | null {
  return TRANSITIONS[status][event] ?? null;
}
