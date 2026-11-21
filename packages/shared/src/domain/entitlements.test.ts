import { describe, expect, it } from 'vitest';
import {
  accessMode,
  can,
  withinLimit,
  type PlanLimits,
  type SubscriptionState,
  type SubscriptionStatus,
} from './entitlements.js';

const now = new Date('2026-11-21T12:00:00Z');
const later = new Date('2026-12-21T12:00:00Z');
const earlier = new Date('2026-10-21T12:00:00Z');

const sub = (status: SubscriptionStatus, extra: Partial<SubscriptionState> = {}) => ({
  status,
  trialEndsAt: null,
  currentPeriodEnd: null,
  ...extra,
});

const plan: PlanLimits = {
  maxStudents: 2,
  maxStaff: null,
  maxDrivesPerYear: 0,
  features: ['analytics'],
};

describe('accessMode for each subscription status', () => {
  it.each([
    ['ACTIVE', sub('ACTIVE'), 'full'],
    ['PAST_DUE (grace period)', sub('PAST_DUE'), 'full'],
    ['TRIALING, trial running', sub('TRIALING', { trialEndsAt: later }), 'full'],
    ['TRIALING, trial over', sub('TRIALING', { trialEndsAt: earlier }), 'read_only'],
    ['TRIALING, no end date', sub('TRIALING'), 'read_only'],
    ['READ_ONLY', sub('READ_ONLY'), 'read_only'],
    ['CANCELLED, paid period running', sub('CANCELLED', { currentPeriodEnd: later }), 'full'],
    ['CANCELLED, paid period over', sub('CANCELLED', { currentPeriodEnd: earlier }), 'read_only'],
    ['no subscription', null, 'read_only'],
  ] as const)('%s → %s', (_, subscription, mode) => {
    expect(accessMode(subscription, now)).toBe(mode);
  });

  it('ends a trial exactly at its end time', () => {
    expect(accessMode(sub('TRIALING', { trialEndsAt: now }), now)).toBe('read_only');
  });
});

describe('can', () => {
  it('needs full access and the feature in the plan', () => {
    expect(can(sub('ACTIVE'), plan, 'analytics', now)).toBe(true);
    expect(can(sub('ACTIVE'), plan, 'exports', now)).toBe(false);
    expect(can(sub('READ_ONLY'), plan, 'analytics', now)).toBe(false);
    expect(can(sub('ACTIVE'), null, 'analytics', now)).toBe(false);
  });
});

describe('withinLimit', () => {
  it.each([
    ['maxStudents', 1, true],
    ['maxStudents', 2, false],
    ['maxStaff', 10_000, true],
    ['maxDrivesPerYear', 0, false],
  ] as const)('%s with %d existing → %s', (limit, current, expected) => {
    expect(withinLimit(plan, limit, current)).toBe(expected);
  });
});
