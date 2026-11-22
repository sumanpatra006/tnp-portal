import { z } from 'zod';
import { idSchema } from '../schemas/common.js';
import { GENDERS, type AcademicLevel } from '../schemas/profile.js';
import type { PlacementPolicy, PlacementTier } from '../schemas/settings.js';

type Gender = (typeof GENDERS)[number];

const hundredths = (max: number) =>
  z
    .number('Enter a number.')
    .min(0, 'Use 0 or more.')
    .max(max, `Use at most ${max}.`)
    .multipleOf(0.01, 'Use at most 2 decimal places.');
const count = (max: number) =>
  z.int('Enter a whole number.').min(0, 'Use 0 or more.').max(max, `Use at most ${max}.`);

/** One drive's eligibility rules. A missing rule means no limit. */
export const eligibilityRuleSchema = z
  .object({
    minCgpa: hundredths(10),
    minTenthPct: hundredths(100),
    /** Applies to students who passed 12th. */
    minTwelfthPct: hundredths(100),
    /** Applies to students who passed a diploma (lateral entry). */
    minDiplomaPct: hundredths(100),
    maxActiveBacklogs: count(50),
    maxTotalBacklogs: count(100),
    allowedDepartmentIds: z.array(idSchema).min(1).max(100),
    graduationYears: z.array(z.int().min(1990).max(2100)).min(1).max(10),
    genders: z.array(z.enum(GENDERS)).min(1),
    maxGapYears: count(10),
  })
  .partial()
  .strict();
export type EligibilityRules = z.infer<typeof eligibilityRuleSchema>;

/** A decimal as a number or string (a Prisma Decimal's `toString()`). */
export type DecimalLike = number | string;

export type EligibilityProfile = {
  departmentId: string;
  graduationYear: number;
  gender: Gender | null;
  cgpa: DecimalLike | null;
  tenthPct: DecimalLike | null;
  twelfthPct: DecimalLike | null;
  diplomaPct: DecimalLike | null;
  activeBacklogs: number;
  totalBacklogs: number;
  gapYears: number;
};

export type PlacementState = {
  placementStatus: 'UNPLACED' | 'PLACED' | 'OPTED_OUT';
  /** Offers the student holds that count toward the policy's limit. */
  offerCount: number;
  /** CTC of the offer the student accepted, when placed. */
  acceptedCtcPaise: number | null;
  /** CTC of the drive being checked. */
  driveCtcPaise: number;
};

export const ELIGIBILITY_REASON_CODES = [
  'CGPA_MISSING',
  'CGPA_TOO_LOW',
  'TENTH_MISSING',
  'TENTH_TOO_LOW',
  'TWELFTH_OR_DIPLOMA_MISSING',
  'TWELFTH_TOO_LOW',
  'DIPLOMA_TOO_LOW',
  'TOO_MANY_ACTIVE_BACKLOGS',
  'TOO_MANY_BACKLOGS',
  'DEPARTMENT_NOT_ALLOWED',
  'BATCH_NOT_ALLOWED',
  'GENDER_NOT_ALLOWED',
  'TOO_MANY_GAP_YEARS',
  'OPTED_OUT',
  'OFFER_LIMIT_REACHED',
  'ALREADY_PLACED',
  'TIER_NOT_HIGHER',
] as const;
export type EligibilityReasonCode = (typeof ELIGIBILITY_REASON_CODES)[number];

export type EligibilityReason = {
  code: EligibilityReasonCode;
  message: string;
  params: Record<string, string | number>;
};

export type EligibilityResult = { eligible: boolean; reasons: EligibilityReason[] };

const DECIMAL = /^\d+(?:\.\d+)?$/;

/** Exact comparison of two non-negative decimals (no float rounding): -1, 0 or 1. */
export function compareDecimal(a: DecimalLike, b: DecimalLike): -1 | 0 | 1 {
  const parts = [String(a), String(b)].map((s) => {
    if (!DECIMAL.test(s)) throw new RangeError(`Not a plain decimal: ${s}`);
    const [whole = '', fraction = ''] = s.split('.');
    return [whole, fraction] as const;
  });
  const [[aw, af], [bw, bf]] = parts as [[string, string], [string, string]];
  const digits = Math.max(af.length, bf.length);
  const x = BigInt(aw + af.padEnd(digits, '0'));
  const y = BigInt(bw + bf.padEnd(digits, '0'));
  return x < y ? -1 : x > y ? 1 : 0;
}

/** The decimal with two places, for messages: 8 → "8.00". */
const twoPlaces = (v: DecimalLike) => {
  const [whole = '0', fraction = ''] = String(v).split('.');
  return `${whole}.${fraction.padEnd(2, '0')}`;
};

/** The highest tier whose minimum the CTC reaches, or null below every tier. */
export function tierForCtc(
  ctcPaise: number,
  tiers: readonly PlacementTier[],
): PlacementTier | null {
  return [...tiers].reverse().find((t) => ctcPaise >= t.minCtcPaise) ?? null;
}

const tierRank = (ctcPaise: number, tiers: readonly PlacementTier[]) => {
  const tier = tierForCtc(ctcPaise, tiers);
  return tier ? tiers.indexOf(tier) : -1;
};

/** The 10th, 12th and diploma percentages from a student's academic records. */
export function schoolPercentages(
  academics: readonly { level: AcademicLevel; scoreType: string; score: DecimalLike }[],
): Pick<EligibilityProfile, 'tenthPct' | 'twelfthPct' | 'diplomaPct'> {
  const pct = (level: AcademicLevel) =>
    academics.find((a) => a.level === level && a.scoreType === 'PERCENTAGE')?.score ?? null;
  return { tenthPct: pct('TENTH'), twelfthPct: pct('TWELFTH'), diplomaPct: pct('DIPLOMA') };
}

/**
 * Pure: whether a student may apply to a drive, with every reason they may not (all rules are
 * checked, not just the first that fails). The API enforces this and the UI shows the reasons.
 */
export function evaluateEligibility(
  profile: EligibilityProfile,
  rules: EligibilityRules,
  policy: PlacementPolicy,
  placement: PlacementState,
): EligibilityResult {
  const reasons: EligibilityReason[] = [];
  const fail = (code: EligibilityReasonCode, message: string, params = {}) =>
    reasons.push({ code, message, params });

  const minimum = (
    value: DecimalLike | null,
    min: number | undefined,
    what: string,
    missing: EligibilityReasonCode,
    low: EligibilityReasonCode,
    unit = '',
  ) => {
    if (min === undefined) return;
    if (value === null) {
      fail(
        missing,
        `Add your ${what} to your profile; this drive needs at least ${twoPlaces(min)}${unit}.`,
        { min },
      );
    } else if (compareDecimal(value, min) < 0) {
      fail(
        low,
        `Your ${what} is ${twoPlaces(value)}${unit}; this drive needs at least ${twoPlaces(min)}${unit}.`,
        { value: String(value), min },
      );
    }
  };

  minimum(profile.cgpa, rules.minCgpa, 'CGPA', 'CGPA_MISSING', 'CGPA_TOO_LOW');
  minimum(
    profile.tenthPct,
    rules.minTenthPct,
    '10th percentage',
    'TENTH_MISSING',
    'TENTH_TOO_LOW',
    '%',
  );

  const { minTwelfthPct, minDiplomaPct } = rules;
  if (minTwelfthPct !== undefined || minDiplomaPct !== undefined) {
    if (profile.twelfthPct === null && profile.diplomaPct === null) {
      fail(
        'TWELFTH_OR_DIPLOMA_MISSING',
        'Add your 12th or diploma percentage to your profile; this drive has a minimum for it.',
      );
    }
    if (profile.twelfthPct !== null) {
      minimum(
        profile.twelfthPct,
        minTwelfthPct,
        '12th percentage',
        'TWELFTH_OR_DIPLOMA_MISSING',
        'TWELFTH_TOO_LOW',
        '%',
      );
    }
    if (profile.diplomaPct !== null) {
      minimum(
        profile.diplomaPct,
        minDiplomaPct,
        'diploma percentage',
        'TWELFTH_OR_DIPLOMA_MISSING',
        'DIPLOMA_TOO_LOW',
        '%',
      );
    }
  }

  const atMost = (
    value: number,
    max: number | undefined,
    code: EligibilityReasonCode,
    what: string,
  ) => {
    if (max !== undefined && value > max) {
      fail(code, `You have ${value} ${what}; this drive allows at most ${max}.`, { value, max });
    }
  };
  atMost(
    profile.activeBacklogs,
    rules.maxActiveBacklogs,
    'TOO_MANY_ACTIVE_BACKLOGS',
    'active backlogs',
  );
  atMost(profile.totalBacklogs, rules.maxTotalBacklogs, 'TOO_MANY_BACKLOGS', 'backlogs in total');
  atMost(profile.gapYears, rules.maxGapYears, 'TOO_MANY_GAP_YEARS', 'gap years');

  if (rules.allowedDepartmentIds && !rules.allowedDepartmentIds.includes(profile.departmentId)) {
    fail('DEPARTMENT_NOT_ALLOWED', 'This drive is not open to your department.');
  }
  if (rules.graduationYears && !rules.graduationYears.includes(profile.graduationYear)) {
    fail('BATCH_NOT_ALLOWED', `This drive is not open to the ${profile.graduationYear} batch.`, {
      value: profile.graduationYear,
    });
  }
  if (rules.genders && (profile.gender === null || !rules.genders.includes(profile.gender))) {
    fail(
      'GENDER_NOT_ALLOWED',
      'This drive is open only to some genders, and yours is not one of them.',
    );
  }

  if (placement.placementStatus === 'OPTED_OUT') {
    fail('OPTED_OUT', 'You have opted out of placements.');
  }
  if (placement.offerCount >= policy.maxOffers) {
    fail(
      'OFFER_LIMIT_REACHED',
      `You already hold ${placement.offerCount} of the ${policy.maxOffers} offers allowed.`,
      {
        value: placement.offerCount,
        max: policy.maxOffers,
      },
    );
  }
  if (placement.placementStatus === 'PLACED' && policy.blockAfterAccept) {
    if (!policy.allowUpgrade) {
      fail('ALREADY_PLACED', 'You have accepted an offer, so you cannot apply to more drives.');
    } else if (
      tierRank(placement.driveCtcPaise, policy.tiers) <=
      tierRank(placement.acceptedCtcPaise ?? 0, policy.tiers)
    ) {
      const tier = tierForCtc(placement.acceptedCtcPaise ?? 0, policy.tiers);
      fail(
        'TIER_NOT_HIGHER',
        'You have accepted an offer; you can apply only to drives in a higher tier.',
        tier ? { tier: tier.name } : {},
      );
    }
  }

  return { eligible: reasons.length === 0, reasons };
}
