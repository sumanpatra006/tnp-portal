import { Skeleton } from '@tnp/ui';
import type { PlacementStats } from '@tnp/shared';
import { headlineFigures } from '../points';

/**
 * The season's figures as a data sheet: label beside reading, tabular and right-aligned. It is
 * deliberately not a row of big-number cards, which reads as a pitch rather than a record.
 */
export function HeadlineFigures({ stats }: { stats: PlacementStats | undefined }) {
  if (!stats) {
    return (
      <div className="grid gap-x-8 gap-y-px sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
        {Array.from({ length: 9 }, (_, i) => (
          <Skeleton key={i} className="h-10" />
        ))}
      </div>
    );
  }
  return (
    <dl className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
      {headlineFigures(stats).map((figure) => (
        <div
          key={figure.label}
          className="flex items-baseline justify-between gap-4 border-b border-line py-2.5"
        >
          <dt className="type-body-dense text-ink-muted">{figure.label}</dt>
          <dd className="type-figure text-ink">{figure.value}</dd>
        </div>
      ))}
    </dl>
  );
}
