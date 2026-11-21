import { describe, expect, it } from 'vitest';
import { createDriveSchema, DRIVE_STATUSES, updateDriveSchema } from '../schemas/drives.js';
import {
  DRIVE_EVENTS,
  driveCtcPaise,
  driveTransition,
  publishProblems,
  type PublishCheckInput,
} from './drive.js';

describe('driveTransition', () => {
  const allowed = [
    ['DRAFT', 'PUBLISH', 'PUBLISHED'],
    ['DRAFT', 'CANCEL', 'CANCELLED'],
    ['PUBLISHED', 'OPEN', 'REGISTRATION_OPEN'],
    ['PUBLISHED', 'CANCEL', 'CANCELLED'],
    ['REGISTRATION_OPEN', 'CLOSE', 'REGISTRATION_CLOSED'],
    ['REGISTRATION_OPEN', 'CANCEL', 'CANCELLED'],
    ['REGISTRATION_CLOSED', 'START', 'IN_PROGRESS'],
    ['IN_PROGRESS', 'DECLARE_RESULTS', 'RESULTS_DECLARED'],
    ['RESULTS_DECLARED', 'CLOSE_DRIVE', 'CLOSED'],
  ] as const;

  it.each(allowed)('%s + %s → %s', (from, event, to) => {
    expect(driveTransition(from, event)).toBe(to);
  });

  it('refuses every other move', () => {
    const ok = new Set(allowed.map(([from, event]) => `${from}:${event}`));
    for (const from of DRIVE_STATUSES) {
      for (const event of DRIVE_EVENTS) {
        if (!ok.has(`${from}:${event}`))
          expect(driveTransition(from, event), `${from}:${event}`).toBeNull();
      }
    }
  });
});

describe('publishProblems', () => {
  const now = new Date('2026-12-01T00:00:00Z');
  const ready: PublishCheckInput = {
    type: 'FULL_TIME',
    description: 'Build things.',
    jobProfiles: [{ ctcPaise: 120_000_000 }],
    registrationOpensAt: '2026-12-02T04:30:00Z',
    registrationClosesAt: '2026-12-05T12:30:00Z',
  };

  it('passes a complete draft', () => {
    expect(publishProblems(ready, now)).toEqual([]);
  });

  it.each<[string, Partial<PublishCheckInput>, string[]]>([
    ['no description', { description: '  ' }, ['DESCRIPTION_MISSING']],
    ['no roles', { jobProfiles: [] }, ['NO_JOB_PROFILE']],
    [
      'a full-time role without CTC',
      { jobProfiles: [{ ctcPaise: 1 }, { ctcPaise: null }] },
      ['CTC_MISSING'],
    ],
    ['no dates', { registrationOpensAt: null }, ['DATES_MISSING']],
    [
      'closing before opening',
      { registrationClosesAt: '2026-12-02T04:30:00Z' },
      ['CLOSES_BEFORE_OPENS'],
    ],
    [
      'closing in the past',
      { registrationOpensAt: '2026-11-01T00:00:00Z', registrationClosesAt: '2026-11-30T00:00:00Z' },
      ['CLOSES_IN_PAST'],
    ],
  ])('flags %s', (_label, change, expected) => {
    expect(publishProblems({ ...ready, ...change }, now)).toEqual(expected);
  });

  it('lets an internship role go without CTC', () => {
    expect(
      publishProblems({ ...ready, type: 'INTERNSHIP', jobProfiles: [{ ctcPaise: null }] }, now),
    ).toEqual([]);
  });
});

describe('driveCtcPaise', () => {
  it('is the best-paid role, or 0', () => {
    expect(driveCtcPaise([{ ctcPaise: 5 }, { ctcPaise: null }, { ctcPaise: 9 }])).toBe(9);
    expect(driveCtcPaise([])).toBe(0);
  });
});

describe('drive schemas', () => {
  const base = {
    companyId: 'cjld2cjxh0000qzrmn831i7rn',
    title: 'SDE',
    type: 'FULL_TIME',
    mode: 'ON_CAMPUS',
  };

  it('creates a draft with defaults', () => {
    expect(createDriveSchema.parse(base)).toMatchObject({
      eligibility: {},
      jobProfiles: [],
      rounds: [],
    });
  });

  it.each([
    [
      'closing before opening',
      { registrationOpensAt: '2026-12-05T00:00:00Z', registrationClosesAt: '2026-12-01T00:00:00Z' },
    ],
    ['an unknown eligibility rule', { eligibility: { minMarks: 1 } }],
    ['fractional paise', { jobProfiles: [{ title: 'SDE', ctcPaise: 1.5 }] }],
    ['an institution id', { institutionId: 'x' }],
  ])('refuses %s', (_label, change) => {
    expect(createDriveSchema.safeParse({ ...base, ...change }).success).toBe(false);
  });

  it('needs at least one field to update', () => {
    expect(updateDriveSchema.safeParse({}).success).toBe(false);
    expect(updateDriveSchema.safeParse({ title: 'New' }).success).toBe(true);
  });
});
