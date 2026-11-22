import type { Metadata } from 'next';
import { Suspense } from 'react';
import { EditDrive } from '@/features/drives/components/builder-page';

export const metadata: Metadata = { title: 'Edit drive' };

// The step lives in the URL (useSearchParams).
export default async function EditDrivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <EditDrive id={id} />
    </Suspense>
  );
}
