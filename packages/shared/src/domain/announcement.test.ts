import { describe, expect, it } from 'vitest';
import { isCurrent, isEveryone, matchesAudience, type Audience } from './announcement.js';

const cse2027 = { departmentId: 'dept-cse', graduationYear: 2027 };

describe('matchesAudience', () => {
  it.each<[string, Audience, { departmentId: string; graduationYear: number }, boolean]>([
    ['an empty audience is everyone', {}, cse2027, true],
    ['empty lists are everyone', { departmentIds: [], graduationYears: [] }, cse2027, true],
    ['a listed department', { departmentIds: ['dept-cse', 'dept-it'] }, cse2027, true],
    ['another department', { departmentIds: ['dept-it'] }, cse2027, false],
    ['a listed year', { graduationYears: [2026, 2027] }, cse2027, true],
    ['another year', { graduationYears: [2026] }, cse2027, false],
    ['both match', { departmentIds: ['dept-cse'], graduationYears: [2027] }, cse2027, true],
    [
      'department matches, year does not',
      { departmentIds: ['dept-cse'], graduationYears: [2028] },
      cse2027,
      false,
    ],
    [
      'year matches, department does not',
      { departmentIds: ['dept-it'], graduationYears: [2027] },
      cse2027,
      false,
    ],
  ])('%s', (_name, audience, student, expected) => {
    expect(matchesAudience(audience, student)).toBe(expected);
  });
});

describe('isEveryone', () => {
  it('is true only when no field limits it', () => {
    expect(isEveryone({})).toBe(true);
    expect(isEveryone({ departmentIds: [], graduationYears: [] })).toBe(true);
    expect(isEveryone({ departmentIds: ['d'] })).toBe(false);
    expect(isEveryone({ graduationYears: [2027] })).toBe(false);
  });
});

describe('isCurrent', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  it('shows what has no expiry or expires later, and hides the rest', () => {
    expect(isCurrent({ expiresAt: null }, now)).toBe(true);
    expect(isCurrent({ expiresAt: new Date('2026-12-02T00:00:00Z') }, now)).toBe(true);
    expect(isCurrent({ expiresAt: '2026-12-01T10:00:00Z' }, now)).toBe(false);
    expect(isCurrent({ expiresAt: new Date('2026-11-30T00:00:00Z') }, now)).toBe(false);
  });
});
