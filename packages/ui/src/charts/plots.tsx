'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

/**
 * One mark of a single-series chart. `display` is the value as people read it, with its unit, so
 * the tooltip and the table view never re-format the number themselves.
 */
export type ChartPoint = {
  key: string;
  label: string;
  value: number;
  display: string;
};

/**
 * The chart palette is navy on light grounds and warm highlight on navy (DESIGN.md › Charts), as
 * CSS variables, so light and dark flip without re-rendering. Coral is never a chart colour.
 */
const MARK = 'var(--chart-mark)';
const GRID = 'var(--chart-grid)';

/** Recessive axes: no axis line, no tick line, muted labels (dataviz › marks and anatomy). */
const AXIS = {
  axisLine: false,
  tickLine: false,
  tick: { fill: 'var(--ink-muted)', fontSize: 12 },
} as const;

const HEIGHT = 280;

/**
 * Charts draw at once. A growing bar or a line drawing itself explains nothing about the figures,
 * so there is no motion here to reduce, and nothing that can be left half-drawn.
 */
const STILL = { isAnimationActive: false } as const;

type TooltipPayload = { payload?: { payload?: ChartPoint }[]; active?: boolean };

/** The hovered mark's own label and reading, on a floating surface. */
function PointTooltip({ active, payload }: TooltipPayload) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="rounded-sheet border border-line bg-surface px-3 py-2 shadow-float">
      <p className="type-label text-ink">{point.label}</p>
      <p className="type-figure text-ink-muted">{point.display}</p>
    </div>
  );
}

const tooltip = (
  <Tooltip
    content={<PointTooltip />}
    // The band highlight would read as a selection; the tooltip alone marks the hovered bar.
    cursor={{ fill: 'var(--selected)' }}
  />
);

type PlotProps = {
  points: ChartPoint[];
  /** Describes the measured axis for screen readers, e.g. "Placed share, in percent". */
  valueLabel: string;
  /** Suffixed to the measured axis's ticks, so the axis carries its unit. */
  unit?: string;
};

/**
 * One bar per row. Category names sit on the left axis, where they have room to be read at any
 * width, so neither a long department name nor a CTC band collides with its neighbour.
 */
export function CategoryBars({ points, valueLabel, unit = '' }: PlotProps) {
  return (
    <div className="tabular-nums" role="img" aria-label={valueLabel}>
      <ResponsiveContainer width="100%" height={Math.max(HEIGHT, points.length * 44)}>
        <BarChart
          data={points}
          layout="vertical"
          margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
          barCategoryGap={8}
        >
          <CartesianGrid stroke={GRID} horizontal={false} />
          <XAxis type="number" tickFormatter={(v: number) => `${v}${unit}`} {...AXIS} />
          <YAxis type="category" dataKey="label" width={112} {...AXIS} />
          {tooltip}
          {/* Flat fill, 4px rounded data-end, square against the baseline. */}
          <Bar dataKey="value" fill={MARK} radius={[0, 4, 4, 0]} maxBarSize={20} {...STILL} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TrendLine({ points, valueLabel, unit = '' }: PlotProps) {
  return (
    <div className="tabular-nums" role="img" aria-label={valueLabel}>
      <ResponsiveContainer width="100%" height={HEIGHT}>
        <LineChart data={points} margin={{ top: 8, right: 24, bottom: 0, left: 8 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" padding={{ left: 16, right: 16 }} {...AXIS} interval={0} />
          <YAxis tickFormatter={(v: number) => `${v}${unit}`} width={48} {...AXIS} />
          {tooltip}
          <Line
            type="linear"
            dataKey="value"
            stroke={MARK}
            strokeWidth={2}
            dot={{ fill: MARK, r: 4, strokeWidth: 0 }}
            activeDot={{ r: 6, strokeWidth: 2, stroke: 'var(--surface)' }}
            {...STILL}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
