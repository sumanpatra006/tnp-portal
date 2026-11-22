import type { Metadata } from 'next';
import { Suspense } from 'react';
import { NewDrive } from '@/features/drives/components/builder-page';

export const metadata: Metadata = { title: 'New drive' };

// The step lives in the URL (useSearchParams).
export default function NewDrivePage() {
  return (
    <Suspense>
      <NewDrive />
    </Suspense>
  );
}
