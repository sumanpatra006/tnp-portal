import { describe, expect, it } from 'vitest';
import type { PlacementPolicy } from '../schemas/settings.js';
import { OFFER_STATUSES } from '../statuses.js';
import { acceptProblem, OFFER_EVENTS, offerTransition, withdrawnOnAccept } from './offer.js';

const LPA = 10_000_000;
const policy: PlacementPolicy = {
  maxOffers: 2,
  tiers: [
    { name: 'Regular', minCtcPaise: 0 },
    { name: 'Dream', minCtcPaise: 10 * LPA },
  ],
  blockAfterAccept: true,
  allowUpgrade: true,
};

describe('offerTransition', () => {
  const allowed = [
    ['ISSUED', 'ACCEPT', 'ACCEPTED'],
    ['ISSUED', 'DECLINE', 'DECLINED'],
    ['ISSUED', 'EXPIRE', 'EXPIRED'],
    ['ISSUED', 'REVOKE', 'REVOKED'],
  ] as const;

  it.each(allowed)('%s + %s → %s', (from, event, to) => {
    expect(offerTransition(from, event)).toBe(to);
  });

  it('refuses every other move', () => {
    const ok = new Set(allowed.map(([from, event]) => `${from}:${event}`));
    for (const from of OFFER_STATUSES) {
      for (const event of OFFER_EVENTS) {
        if (!ok.has(`${from}:${event}`)) expect(offerTransition(from, event)).toBeNull();
      }
    }
  });
});

describe('acceptProblem', () => {
  it.each<[string, Partial<PlacementPolicy>, number, number | null, number, string | null]>([
    ['a first offer', {}, 0, null, 5 * LPA, null],
    ['the limit reached', { maxOffers: 1 }, 1, 6 * LPA, 20 * LPA, 'OFFER_LIMIT_REACHED'],
    ['an upgrade to a higher tier', {}, 1, 6 * LPA, 12 * LPA, null],
    ['a second offer in the same tier', {}, 1, 6 * LPA, 8 * LPA, 'TIER_NOT_HIGHER'],
    [
      'a second offer when upgrades are off',
      { allowUpgrade: false },
      1,
      6 * LPA,
      20 * LPA,
      'ALREADY_PLACED',
    ],
    [
      'a second offer without block-after-accept',
      { blockAfterAccept: false },
      1,
      6 * LPA,
      5 * LPA,
      null,
    ],
  ])('%s', (_label, change, count, best, ctc, expected) => {
    expect(acceptProblem({ ...policy, ...change }, { count, bestCtcPaise: best }, ctc)).toBe(
      expected,
    );
  });
});

describe('withdrawnOnAccept', () => {
  const open = [
    { id: 'same-tier', ctcPaise: 7 * LPA },
    { id: 'higher-tier', ctcPaise: 15 * LPA },
    { id: 'no-ctc', ctcPaise: null },
  ];

  it('withdraws open applications except higher tiers when upgrades are allowed', () => {
    expect(withdrawnOnAccept(policy, 6 * LPA, open)).toEqual(['same-tier', 'no-ctc']);
  });

  it('withdraws all of them when upgrades are off', () => {
    expect(withdrawnOnAccept({ ...policy, allowUpgrade: false }, 6 * LPA, open)).toEqual([
      'same-tier',
      'higher-tier',
      'no-ctc',
    ]);
  });

  it('withdraws none without block-after-accept', () => {
    expect(withdrawnOnAccept({ ...policy, blockAfterAccept: false }, 6 * LPA, open)).toEqual([]);
  });
});
