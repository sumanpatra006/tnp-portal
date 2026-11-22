import type { PlacementPolicy } from '../schemas/settings.js';
import type { OfferStatus } from '../statuses.js';
import { tierForCtc } from './eligibility.js';

export const OFFER_EVENTS = ['ISSUE', 'ACCEPT', 'DECLINE', 'EXPIRE', 'REVOKE'] as const;
export type OfferEventName = (typeof OFFER_EVENTS)[number];

const TRANSITIONS: Record<OfferStatus, Partial<Record<OfferEventName, OfferStatus>>> = {
  ISSUED: { ACCEPT: 'ACCEPTED', DECLINE: 'DECLINED', EXPIRE: 'EXPIRED', REVOKE: 'REVOKED' },
  ACCEPTED: {},
  DECLINED: {},
  EXPIRED: {},
  REVOKED: {},
};

/** Pure: the status `event` moves an offer to, or null when it is not allowed. */
export function offerTransition(status: OfferStatus, event: OfferEventName): OfferStatus | null {
  return TRANSITIONS[status][event] ?? null;
}

const tierRank = (ctcPaise: number, policy: PlacementPolicy) => {
  const tier = tierForCtc(ctcPaise, policy.tiers);
  return tier ? policy.tiers.indexOf(tier) : -1;
};

export const ACCEPT_PROBLEMS = [
  'OFFER_LIMIT_REACHED',
  'ALREADY_PLACED',
  'TIER_NOT_HIGHER',
] as const;
export type AcceptProblem = (typeof ACCEPT_PROBLEMS)[number];

/**
 * Pure: why the placement policy stops the student from accepting an offer of `ctcPaise`, or
 * null when they may. `accepted` is what they have accepted already.
 */
export function acceptProblem(
  policy: PlacementPolicy,
  accepted: { count: number; bestCtcPaise: number | null },
  ctcPaise: number,
): AcceptProblem | null {
  if (accepted.count >= policy.maxOffers) return 'OFFER_LIMIT_REACHED';
  if (accepted.count > 0 && policy.blockAfterAccept) {
    if (!policy.allowUpgrade) return 'ALREADY_PLACED';
    if (tierRank(ctcPaise, policy) <= tierRank(accepted.bestCtcPaise ?? 0, policy)) {
      return 'TIER_NOT_HIGHER';
    }
  }
  return null;
}

/**
 * Pure: which of the student's other open applications accepting an offer of `ctcPaise`
 * withdraws. With block-after-accept, all of them, except roles in a higher tier when the
 * policy allows upgrades.
 */
export function withdrawnOnAccept(
  policy: PlacementPolicy,
  ctcPaise: number,
  open: readonly { id: string; ctcPaise: number | null }[],
): string[] {
  if (!policy.blockAfterAccept) return [];
  const accepted = tierRank(ctcPaise, policy);
  return open
    .filter((a) => !(policy.allowUpgrade && tierRank(a.ctcPaise ?? 0, policy) > accepted))
    .map((a) => a.id);
}
