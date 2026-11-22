import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CalendarScreen } from '@/features/drives/components/calendar-screen';

export const metadata: Metadata = { title: 'Calendar' };

// The view and date live in the URL (useSearchParams).
export default function CalendarPage() {
  return (
    <Suspense>
      <CalendarScreen />
    </Suspense>
  );
}
