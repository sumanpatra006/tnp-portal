import type { BreakdownRow, PlacementStats } from '@tnp/shared';
import type { GroupedRow, StatsRow } from './analytics.repository.js';

const round = (value: number, places: number) => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};

/** Paise fit a JS integer well past any realistic CTC, so BigInt is widened for JSON. */
const money = (value: bigint | null) => (value === null ? null : Number(value));

export const toStats = (r: StatsRow): PlacementStats => {
  // Opted-out students are in the cohort but out of the placement rate.
  const considered = r.eligible - r.opted_out;
  return {
    eligibleStudents: r.eligible,
    optedOut: r.opted_out,
    placedCount: r.placed_count,
    placedPercent: considered > 0 ? round((r.placed_count / considered) * 100, 1) : 0,
    medianCtcPaise: money(r.median_ctc),
    averageCtcPaise: money(r.avg_ctc),
    highestCtcPaise: money(r.max_ctc),
    offerCount: r.offer_count,
    offersPerStudent: r.offered_students > 0 ? round(r.offer_count / r.offered_students, 2) : 0,
  };
};

export const toBreakdownRow = (r: GroupedRow): BreakdownRow => ({
  ...toStats(r),
  key: r.key,
  label: r.label,
});
