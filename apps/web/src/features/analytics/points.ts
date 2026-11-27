import type { BreakdownRow, PlacementStats } from '@tnp/shared';
import type { ChartPoint } from '@tnp/ui/charts';
import { formatLpa } from '@/lib/money';

/** Every figure carries its unit and Indian grouping (DESIGN.md › The Measured Number Rule). */
const count = (value: number) => value.toLocaleString('en-IN');
const money = (paise: number | null) => (paise === null ? '—' : formatLpa(paise));
const percent = (value: number) => `${value.toLocaleString('en-IN')}%`;

/** Share of each group that was placed. */
export const placedShare = (rows: readonly BreakdownRow[]): ChartPoint[] =>
  rows.map((row) => ({
    key: row.key,
    label: row.label,
    value: row.placedPercent,
    display: `${percent(row.placedPercent)} placed · ${count(row.placedCount)} of ${count(
      row.eligibleStudents - row.optedOut,
    )}`,
  }));

/** How many students each group placed; used where the group is not a cohort, like a CTC band. */
export const placedCount = (rows: readonly BreakdownRow[]): ChartPoint[] =>
  rows.map((row) => ({
    key: row.key,
    label: row.label,
    value: row.placedCount,
    display: `${count(row.placedCount)} ${row.placedCount === 1 ? 'student' : 'students'}`,
  }));

/** The headline figures, in reading order, as label and reading. */
export const headlineFigures = (s: PlacementStats) => [
  { label: 'Eligible students', value: count(s.eligibleStudents) },
  { label: 'Opted out', value: count(s.optedOut) },
  { label: 'Placed', value: count(s.placedCount) },
  { label: 'Placed share', value: percent(s.placedPercent) },
  { label: 'Median CTC', value: money(s.medianCtcPaise) },
  { label: 'Average CTC', value: money(s.averageCtcPaise) },
  { label: 'Highest CTC', value: money(s.highestCtcPaise) },
  { label: 'Offers made', value: count(s.offerCount) },
  { label: 'Offers per student', value: s.offersPerStudent.toLocaleString('en-IN') },
];

/** One row of the company table, pre-formatted. */
export const companyRows = (rows: readonly BreakdownRow[]) =>
  rows.map((row) => ({
    key: row.key,
    label: row.label,
    offers: count(row.offerCount),
    placed: count(row.placedCount),
    median: money(row.medianCtcPaise),
    highest: money(row.highestCtcPaise),
  }));

/** The graduation years with students, newest first, taken from the year breakdown. */
export const batchOptions = (rows: readonly BreakdownRow[]) =>
  [...rows].reverse().map((row) => ({ value: row.key, label: row.label }));
