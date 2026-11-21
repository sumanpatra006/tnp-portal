import { describe, expect, it } from 'vitest';
import { placementPolicySchema } from '../schemas/settings.js';
import { lpaToPaise, paiseToLpa } from './money.js';

describe('lpaToPaise', () => {
  it.each([
    ['0', 0],
    ['1', 10_000_000],
    ['3.3', 33_000_000],
    ['12.5', 125_000_000],
    ['12.05', 120_500_000],
    [' 40 ', 400_000_000],
    ['9999.99', 99_999_900_000],
  ])('%s LPA is %d paise', (lpa, paise) => {
    expect(lpaToPaise(lpa)).toBe(paise);
  });

  it.each(['', 'abc', '1.234', '-1', '1e3', '12,5', '10000'])('refuses %j', (lpa) => {
    expect(lpaToPaise(lpa)).toBeNull();
  });
});

describe('paiseToLpa', () => {
  it.each([
    [0, '0'],
    [10_000_000, '1'],
    [33_000_000, '3.3'],
    [120_500_000, '12.05'],
  ])('%d paise is %s LPA', (paise, lpa) => {
    expect(paiseToLpa(paise)).toBe(lpa);
  });

  it('round-trips what a user can type', () => {
    for (const lpa of ['0.01', '4.5', '10', '25.75']) {
      expect(paiseToLpa(lpaToPaise(lpa) ?? -1)).toBe(lpa);
    }
  });
});

describe('placementPolicySchema', () => {
  const policy = { maxOffers: 1, tiers: [], blockAfterAccept: true, allowUpgrade: true };

  it('accepts the default policy and ascending tiers', () => {
    expect(placementPolicySchema.safeParse(policy).success).toBe(true);
    const tiers = [
      { name: 'Regular', minCtcPaise: 0 },
      { name: 'Dream', minCtcPaise: 100_000_000 },
    ];
    expect(placementPolicySchema.safeParse({ ...policy, tiers }).success).toBe(true);
  });

  it.each([
    [
      'tiers out of order',
      [
        { name: 'A', minCtcPaise: 5 },
        { name: 'B', minCtcPaise: 5 },
      ],
    ],
    [
      'repeated names',
      [
        { name: 'Dream', minCtcPaise: 1 },
        { name: 'dream', minCtcPaise: 2 },
      ],
    ],
  ])('refuses %s', (_, tiers) => {
    expect(placementPolicySchema.safeParse({ ...policy, tiers }).success).toBe(false);
  });

  it('needs at least one offer', () => {
    expect(placementPolicySchema.safeParse({ ...policy, maxOffers: 0 }).success).toBe(false);
  });
});
