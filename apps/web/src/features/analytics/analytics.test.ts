import type { BreakdownRow, PlacementStats } from '@tnp/shared';
import { describe, expect, it } from 'vitest';
import { batchOptions, companyRows, headlineFigures, placedCount, placedShare } from './points';
import { toFilter } from './use-filters';

const LPA = 10_000_000;

const row = (over: Partial<BreakdownRow>): BreakdownRow => ({
  key: 'k',
  label: 'CSE',
  eligibleStudents: 10,
  optedOut: 2,
  placedCount: 4,
  placedPercent: 50,
  medianCtcPaise: 12 * LPA,
  averageCtcPaise: 12 * LPA,
  highestCtcPaise: 16 * LPA,
  offerCount: 5,
  offersPerStudent: 1.25,
  ...over,
});

describe('chart points', () => {
  it('reads a share against the students it was counted out of', () => {
    expect(placedShare([row({})])).toEqual([
      { key: 'k', label: 'CSE', value: 50, display: '50% placed · 4 of 8' },
    ]);
  });

  it('counts students, and says "student" when there is one', () => {
    expect(placedCount([row({ placedCount: 1 })])[0]?.display).toBe('1 student');
    expect(placedCount([row({ placedCount: 0 })])[0]?.display).toBe('0 students');
    expect(placedCount([row({ placedCount: 12 })])[0]?.display).toBe('12 students');
  });

  it('gives every headline figure its unit, and an em dash where there is no CTC', () => {
    const stats: PlacementStats = {
      eligibleStudents: 1200,
      optedOut: 30,
      placedCount: 900,
      placedPercent: 76.9,
      medianCtcPaise: null,
      averageCtcPaise: null,
      highestCtcPaise: null,
      offerCount: 1000,
      offersPerStudent: 1.11,
    };
    const figures = Object.fromEntries(headlineFigures(stats).map((f) => [f.label, f.value]));
    expect(figures).toMatchObject({
      // Indian grouping: 1,200 not 1200.
      'Eligible students': '1,200',
      'Placed share': '76.9%',
      'Median CTC': '—',
      'Highest CTC': '—',
      'Offers per student': '1.11',
    });
  });

  it('formats a company row, CTCs in LPA', () => {
    expect(companyRows([row({ key: 'c1', label: 'Acme' })])[0]).toEqual({
      key: 'c1',
      label: 'Acme',
      offers: '5',
      placed: '4',
      median: '₹ 12 LPA',
      highest: '₹ 16 LPA',
    });
  });

  it('offers the newest batch first', () => {
    const years = [row({ key: '2025', label: '2025' }), row({ key: '2027', label: '2027' })];
    expect(batchOptions(years).map((o) => o.value)).toEqual(['2027', '2025']);
  });
});

describe('filters from the URL', () => {
  it('keeps only what the API understands', () => {
    expect(toFilter({ graduationYear: '2027', driveType: 'FULL_TIME' })).toEqual({
      graduationYear: 2027,
      driveType: 'FULL_TIME',
    });
    expect(toFilter({ graduationYear: 'soon', driveType: 'PART_TIME' })).toEqual({});
    expect(toFilter({})).toEqual({});
  });

  // The band's upper edge is exclusive; maxCtcPaise is inclusive, so a 10 LPA offer must land in
  // "10 to 20" and never in "5 to 10".
  it('turns a CTC band into an inclusive range, open at the top', () => {
    expect(toFilter({ ctcBand: '5-10' })).toEqual({
      minCtcPaise: 5 * LPA,
      maxCtcPaise: 10 * LPA - 1,
    });
    expect(toFilter({ ctcBand: '20-plus' })).toEqual({ minCtcPaise: 20 * LPA });
    expect(toFilter({ ctcBand: 'made-up' })).toEqual({});
  });
});
