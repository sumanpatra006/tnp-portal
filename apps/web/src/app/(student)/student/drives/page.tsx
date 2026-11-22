import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DriveFeed } from '@/features/drives/student/drive-feed';

export const metadata: Metadata = { title: 'Drives' };

// The filters and page live in the URL (useSearchParams).
export default function StudentDrivesPage() {
  return (
    <Suspense>
      <DriveFeed />
    </Suspense>
  );
}
