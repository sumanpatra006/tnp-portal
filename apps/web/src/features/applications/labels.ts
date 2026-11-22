import type { AcceptProblem, ApplicationStatus, OfferStatus, Stage } from '@tnp/shared';

// Plain constants (labels.test.ts keeps them equal to @tnp/shared), so pages do not load zod.

export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = {
  APPLIED: 'Applied',
  SHORTLISTED: 'Shortlisted',
  IN_ROUNDS: 'In rounds',
  SELECTED: 'Selected',
  REJECTED: 'Not selected',
  WITHDRAWN: 'Withdrawn',
};

const STAGE: Record<ApplicationStatus, Stage> = {
  APPLIED: 'applied',
  SHORTLISTED: 'shortlisted',
  IN_ROUNDS: 'shortlisted',
  SELECTED: 'selected',
  REJECTED: 'not_selected',
  WITHDRAWN: 'withdrawn',
};

/** The stole stage: a selected application is `placed` once its offer is accepted. */
export const stageOf = (status: ApplicationStatus, offerStatus?: OfferStatus): Stage =>
  status === 'SELECTED' && offerStatus === 'ACCEPTED' ? 'placed' : STAGE[status];

export const OFFER_STATUS_LABEL: Record<OfferStatus, string> = {
  ISSUED: 'Waiting for your answer',
  ACCEPTED: 'Accepted',
  DECLINED: 'Declined',
  EXPIRED: 'Expired',
  REVOKED: 'Withdrawn by T&P',
};

/** History lines, as the student reads them. */
export const EVENT_LABEL: Record<string, string> = {
  APPLY: 'You applied',
  WITHDRAW: 'You withdrew',
  AUTO_WITHDRAW: 'Withdrawn: you accepted another offer',
  SHORTLIST: 'Shortlisted',
  START_ROUNDS: 'Moved on to the next round',
  SELECT: 'Selected',
  REJECT: 'Not selected',
  ROUND_RESULT: 'Round result recorded',
};

export const ACCEPT_PROBLEM_TEXT: Record<AcceptProblem, string> = {
  OFFER_LIMIT_REACHED: 'You already hold as many offers as your college’s placement policy allows.',
  ALREADY_PLACED: 'You have accepted an offer, and your college’s policy allows only one.',
  TIER_NOT_HIGHER:
    'You have accepted an offer; your college’s policy allows another only in a higher pay tier.',
};
