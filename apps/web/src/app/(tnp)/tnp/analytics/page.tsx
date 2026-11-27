import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AnalyticsScreen } from '@/features/analytics/components/analytics-screen';

export const metadata: Metadata = { title: 'Analytics' };

// The filter bar lives in the URL (useSearchParams).
export default function AnalyticsPage() {
  return (
    <Suspense>
      <AnalyticsScreen />
    </Suspense>
  );
}
