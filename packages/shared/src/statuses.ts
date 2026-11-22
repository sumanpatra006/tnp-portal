export const APPLICATION_STATUSES = [
  'APPLIED',
  'SHORTLISTED',
  'IN_ROUNDS',
  'SELECTED',
  'REJECTED',
  'WITHDRAWN',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const OFFER_STATUSES = ['ISSUED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REVOKED'] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

export const ROUND_OUTCOMES = ['QUALIFIED', 'REJECTED', 'ABSENT'] as const;
export type RoundOutcome = (typeof ROUND_OUTCOMES)[number];
