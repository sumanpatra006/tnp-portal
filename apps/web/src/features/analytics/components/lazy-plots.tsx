'use client';

import { Skeleton } from '@tnp/ui';
import dynamic from 'next/dynamic';

/**
 * Recharts is far larger than the rest of this route put together, so the plots are fetched
 * after the page is interactive. The figures, the filter bar and every table view are already
 * readable by then, and each plot shows its own placeholder until it arrives.
 */
const loading = () => <Skeleton className="h-[280px]" />;

export const CategoryBars = dynamic(
  () => import('@tnp/ui/charts/plots').then((m) => m.CategoryBars),
  { ssr: false, loading },
);

export const TrendLine = dynamic(() => import('@tnp/ui/charts/plots').then((m) => m.TrendLine), {
  ssr: false,
  loading,
});
