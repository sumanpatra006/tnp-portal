import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ApplicantsPage as Board } from '@/features/applicants/components/applicants-page';

export const metadata: Metadata = { title: 'Applicants' };

// The round tab and paging live in the URL (useSearchParams).
export default async function ApplicantsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <Board driveId={id} />
    </Suspense>
  );
}
