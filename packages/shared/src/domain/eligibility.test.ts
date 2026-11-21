import { describe, expect, it } from 'vitest';
import type { PlacementPolicy } from '../schemas/settings.js';
import {
  compareDecimal,
  eligibilityRuleSchema,
  evaluateEligibility,
  schoolPercentages,
  tierForCtc,
  type EligibilityProfile,
  type EligibilityRules,
  type PlacementState,
} from './eligibility.js';

const LPA = 10_000_000;
const tiers = [
  { name: 'Regular', minCtcPaise: 0 },
  { name: 'Dream', minCtcPaise: 10 * LPA },
  { name: 'Super dream', minCtcPaise: 20 * LPA },
];
const policy: PlacementPolicy = { maxOffers: 2, tiers, blockAfterAccept: true, allowUpgrade: true };

const profile: EligibilityProfile = {
  departmentId: 'dept-cse',
  graduationYear: 2027,
  gender: 'FEMALE',
  cgpa: '8.00',
  tenthPct: '91.40',
  twelfthPct: '88.00',
  diplomaPct: null,
  activeBacklogs: 0,
  totalBacklogs: 1,
  gapYears: 0,
};
const unplaced: PlacementState = {
  placementStatus: 'UNPLACED',
  offerCount: 0,
  acceptedCtcPaise: null,
  driveCtcPaise: 6 * LPA,
};
const allRules: EligibilityRules = {
  minCgpa: 8,
  minTenthPct: 60,
  minTwelfthPct: 60,
  minDiplomaPct: 65,
  maxActiveBacklogs: 0,
  maxTotalBacklogs: 2,
  allowedDepartmentIds: ['dept-cse', 'dept-it'],
  graduationYears: [2027],
  genders: ['FEMALE', 'MALE'],
  maxGapYears: 1,
};

const codes = (
  p: Partial<EligibilityProfile>,
  r: EligibilityRules,
  s: Partial<PlacementState> = {},
  pol = policy,
) =>
  evaluateEligibility({ ...profile, ...p }, r, pol, { ...unplaced, ...s }).reasons.map(
    (x) => x.code,
  );

describe('compareDecimal', () => {
  it.each([
    ['7.995', '8.00', -1],
    ['8.00', '8', 0],
    ['8', 8, 0],
    [8.01, 8, 1],
    ['10', '9.99', 1],
    [0.1, '0.10', 0],
  ] as const)('%s vs %s → %i', (a, b, expected) => {
    expect(compareDecimal(a, b)).toBe(expected);
  });

  it('refuses values that are not plain decimals', () => {
    expect(() => compareDecimal('-1', 2)).toThrow(RangeError);
    expect(() => compareDecimal(1e-7, 2)).toThrow(RangeError);
  });
});

describe('evaluateEligibility', () => {
  it('passes a student who meets every rule', () => {
    expect(evaluateEligibility(profile, allRules, policy, unplaced)).toEqual({
      eligible: true,
      reasons: [],
    });
  });

  it('passes anyone when the drive has no rules', () => {
    expect(codes({ cgpa: null, tenthPct: null, twelfthPct: null }, {})).toEqual([]);
  });

  it('refuses a CGPA of 7.995 against 8.00 and accepts 8.00', () => {
    expect(codes({ cgpa: 7.995 }, { minCgpa: 8 })).toEqual(['CGPA_TOO_LOW']);
    expect(codes({ cgpa: '8.00' }, { minCgpa: 8 })).toEqual([]);
  });

  it.each<[string, Partial<EligibilityProfile>, EligibilityRules, string[]]>([
    ['no CGPA', { cgpa: null }, { minCgpa: 6 }, ['CGPA_MISSING']],
    ['a low 10th', { tenthPct: '59.99' }, { minTenthPct: 60 }, ['TENTH_TOO_LOW']],
    ['no 10th', { tenthPct: null }, { minTenthPct: 60 }, ['TENTH_MISSING']],
    ['a low 12th', { twelfthPct: '59.50' }, { minTwelfthPct: 60 }, ['TWELFTH_TOO_LOW']],
    [
      'a low diploma',
      { twelfthPct: null, diplomaPct: '64.99' },
      { minDiplomaPct: 65 },
      ['DIPLOMA_TOO_LOW'],
    ],
    [
      'neither 12th nor diploma',
      { twelfthPct: null },
      { minTwelfthPct: 60 },
      ['TWELFTH_OR_DIPLOMA_MISSING'],
    ],
    [
      'two active backlogs',
      { activeBacklogs: 2 },
      { maxActiveBacklogs: 1 },
      ['TOO_MANY_ACTIVE_BACKLOGS'],
    ],
    ['three backlogs ever', { totalBacklogs: 3 }, { maxTotalBacklogs: 2 }, ['TOO_MANY_BACKLOGS']],
    [
      'another department',
      { departmentId: 'dept-me' },
      { allowedDepartmentIds: ['dept-cse'] },
      ['DEPARTMENT_NOT_ALLOWED'],
    ],
    ['another batch', { graduationYear: 2026 }, { graduationYears: [2027] }, ['BATCH_NOT_ALLOWED']],
    ['another gender', { gender: 'MALE' }, { genders: ['FEMALE'] }, ['GENDER_NOT_ALLOWED']],
    ['no gender given', { gender: null }, { genders: ['FEMALE'] }, ['GENDER_NOT_ALLOWED']],
    ['two gap years', { gapYears: 2 }, { maxGapYears: 1 }, ['TOO_MANY_GAP_YEARS']],
  ])('refuses %s', (_label, p, r, expected) => {
    expect(codes(p, r)).toEqual(expected);
  });

  it.each<[string, Partial<EligibilityProfile>, EligibilityRules]>([
    ['exactly the minimum 10th', { tenthPct: '60' }, { minTenthPct: 60 }],
    [
      'a diploma student under a 12th-only minimum',
      { twelfthPct: null, diplomaPct: '50' },
      { minTwelfthPct: 60 },
    ],
    ['a 12th student under a diploma-only minimum', {}, { minDiplomaPct: 90 }],
    ['exactly the backlog limit', { activeBacklogs: 1 }, { maxActiveBacklogs: 1 }],
  ])('accepts %s', (_label, p, r) => {
    expect(codes(p, r)).toEqual([]);
  });

  it('checks a student with both 12th and diploma against each minimum', () => {
    expect(codes({ diplomaPct: '70' }, { minTwelfthPct: 90, minDiplomaPct: 60 })).toEqual([
      'TWELFTH_TOO_LOW',
    ]);
  });

  it('reports every failing rule, not just the first', () => {
    const result = evaluateEligibility(
      { ...profile, cgpa: '6.5', activeBacklogs: 3, departmentId: 'dept-me' },
      allRules,
      policy,
      { ...unplaced, placementStatus: 'OPTED_OUT' },
    );
    expect(result.eligible).toBe(false);
    expect(result.reasons.map((r) => r.code)).toEqual([
      'CGPA_TOO_LOW',
      'TOO_MANY_ACTIVE_BACKLOGS',
      'DEPARTMENT_NOT_ALLOWED',
      'OPTED_OUT',
    ]);
    expect(result.reasons[0]).toEqual({
      code: 'CGPA_TOO_LOW',
      message: 'Your CGPA is 6.50; this drive needs at least 8.00.',
      params: { value: '6.5', min: 8 },
    });
  });

  describe('placement policy', () => {
    const placed = (
      acceptedLpa: number,
      driveLpa: number,
      extra: Partial<PlacementState> = {},
    ) => ({
      placementStatus: 'PLACED' as const,
      offerCount: 1,
      acceptedCtcPaise: acceptedLpa * LPA,
      driveCtcPaise: driveLpa * LPA,
      ...extra,
    });

    it.each<[string, Partial<PlacementState>, Partial<PlacementPolicy>, string[]]>([
      ['opted out', { placementStatus: 'OPTED_OUT' }, {}, ['OPTED_OUT']],
      ['at the offer limit', { offerCount: 2 }, {}, ['OFFER_LIMIT_REACHED']],
      ['placed, upgrading to a higher tier', placed(6, 12), {}, []],
      ['placed, same tier', placed(6, 8), {}, ['TIER_NOT_HIGHER']],
      ['placed, lower tier', placed(12, 6), {}, ['TIER_NOT_HIGHER']],
      ['placed, upgrades not allowed', placed(6, 25), { allowUpgrade: false }, ['ALREADY_PLACED']],
      ['placed, not blocked after accepting', placed(6, 6), { blockAfterAccept: false }, []],
      ['placed with no tiers', placed(6, 25), { tiers: [] }, ['TIER_NOT_HIGHER']],
      [
        'placed and at the offer limit',
        placed(6, 12, { offerCount: 2 }),
        {},
        ['OFFER_LIMIT_REACHED'],
      ],
    ])('%s', (_label, state, pol, expected) => {
      expect(codes({}, {}, state, { ...policy, ...pol })).toEqual(expected);
    });

    it('names the tier already reached', () => {
      const [reason] = evaluateEligibility(profile, {}, policy, placed(12, 15)).reasons;
      expect(reason?.params).toEqual({ tier: 'Dream' });
    });
  });
});

describe('tierForCtc', () => {
  it.each([
    [0, 'Regular'],
    [10 * LPA - 1, 'Regular'],
    [10 * LPA, 'Dream'],
    [45 * LPA, 'Super dream'],
  ])('%i paise → %s', (ctc, name) => {
    expect(tierForCtc(ctc, tiers)?.name).toBe(name);
  });

  it('is null below every tier', () => {
    expect(tierForCtc(5 * LPA, [{ name: 'Dream', minCtcPaise: 10 * LPA }])).toBeNull();
  });
});

describe('schoolPercentages', () => {
  it('takes percentages only, by level', () => {
    expect(
      schoolPercentages([
        { level: 'TENTH', scoreType: 'PERCENTAGE', score: '91.4' },
        { level: 'DIPLOMA', scoreType: 'PERCENTAGE', score: 78 },
        { level: 'TWELFTH', scoreType: 'CGPA', score: '9.1' },
        { level: 'UG_SEMESTER', scoreType: 'SGPA', score: '8.2' },
      ]),
    ).toEqual({ tenthPct: '91.4', twelfthPct: null, diplomaPct: 78 });
  });
});

describe('eligibilityRuleSchema', () => {
  it('accepts an empty rule set and a full one', () => {
    expect(eligibilityRuleSchema.parse({})).toEqual({});
    expect(
      eligibilityRuleSchema.safeParse({ ...allRules, allowedDepartmentIds: undefined }).success,
    ).toBe(true);
  });

  it.each([
    ['an unknown rule', { minMarks: 60 }],
    ['three decimals', { minCgpa: 7.995 }],
    ['a CGPA over 10', { minCgpa: 10.5 }],
    ['a percentage over 100', { minTenthPct: 101 }],
    ['an empty department list', { allowedDepartmentIds: [] }],
    ['a fractional backlog limit', { maxActiveBacklogs: 0.5 }],
  ])('refuses %s', (_label, input) => {
    expect(eligibilityRuleSchema.safeParse(input).success).toBe(false);
  });
});
