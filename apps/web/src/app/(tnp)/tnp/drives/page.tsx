import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DrivesScreen } from '@/features/drives/components/drives-screen';

export const metadata: Metadata = { title: 'Drives' };

// Filters and paging live in the URL (useSearchParams).
export default function DrivesPage() {
  return (
    <Suspense>
      <DrivesScreen />
    </Suspense>
  );
}
