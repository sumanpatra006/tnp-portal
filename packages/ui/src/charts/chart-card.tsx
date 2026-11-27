'use client';

import { TableIcon } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Button } from '@tnp/ui/components/button';
import { cn } from '@tnp/ui/lib/utils';
import type { ChartPoint } from '@tnp/ui/charts/plots';

type ChartCardProps = {
  title: string;
  /** What the figures mean, including the cohort they cover. */
  description?: ReactNode;
  points: ChartPoint[];
  /** Heads the measured column of the table view, e.g. "Placed". */
  valueHeader: string;
  /** Heads the category column, e.g. "Department". */
  categoryHeader: string;
  /** Shown instead of the chart when there is nothing to plot. */
  empty: ReactNode;
  /** The plot itself, built from the same points. */
  children: ReactNode;
  className?: string;
};

/**
 * A chart with its heading and a table view of the same numbers. Every chart carries the toggle:
 * the table is how the figures stay available to screen readers, to print, and to anyone who
 * cannot separate the marks by sight.
 */
export function ChartCard({
  title,
  description,
  points,
  valueHeader,
  categoryHeader,
  empty,
  children,
  className,
}: ChartCardProps) {
  const [asTable, setAsTable] = useState(false);
  const bodyId = useId();

  return (
    <section
      className={cn(
        'flex flex-col gap-4 rounded-sheet border border-line bg-surface p-4',
        className,
      )}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="type-title text-ink">{title}</h3>
          {description && (
            <p className="max-w-measure type-body-dense text-ink-muted">{description}</p>
          )}
        </div>
        {points.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            icon={TableIcon}
            aria-expanded={asTable}
            aria-controls={bodyId}
            onClick={() => setAsTable((on) => !on)}
          >
            {asTable ? 'View as chart' : 'View as table'}
          </Button>
        )}
      </header>
      <div id={bodyId}>
        {points.length === 0 ? (
          empty
        ) : asTable ? (
          <table className="w-full type-body-dense">
            <caption className="sr-only">{`${title}, as a table`}</caption>
            <thead>
              <tr className="border-b border-line bg-surface-raised">
                <th scope="col" className="px-3 py-2 text-left type-label text-ink">
                  {categoryHeader}
                </th>
                <th scope="col" className="px-3 py-2 text-right type-label text-ink">
                  {valueHeader}
                </th>
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.key} className="border-b border-line last:border-0">
                  <th scope="row" className="px-3 py-2 text-left font-normal text-ink">
                    {point.label}
                  </th>
                  <td className="px-3 py-2 text-right type-figure text-ink">{point.display}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          children
        )}
      </div>
    </section>
  );
}
