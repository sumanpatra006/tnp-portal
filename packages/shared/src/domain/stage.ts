import type { ApplicationStatus, OfferStatus } from '../statuses.js';

/** Stages of the stole status column, in procession order. */
export const STAGES = [
  'draft',
  'verified',
  'applied',
  'shortlisted',
  'selected',
  'placed',
  'not_selected',
  'withdrawn',
] as const;
export type Stage = (typeof STAGES)[number];

const BY_STATUS = {
  APPLIED: 'applied',
  SHORTLISTED: 'shortlisted',
  IN_ROUNDS: 'shortlisted',
  SELECTED: 'selected',
  REJECTED: 'not_selected',
  WITHDRAWN: 'withdrawn',
} as const satisfies Record<ApplicationStatus, Stage>;

/** A selected application becomes `placed` once its offer is accepted. */
export function stageFromApplicationStatus(
  status: ApplicationStatus,
  offerStatus?: OfferStatus,
): Stage {
  if (status === 'SELECTED' && offerStatus === 'ACCEPTED') return 'placed';
  return BY_STATUS[status];
}
