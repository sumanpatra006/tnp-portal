import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ApplicantsBoard } from '@/features/recruiter/components/applicants-board';

export const metadata: Metadata = { title: 'Applicants' };

// The round tab and paging live in the URL (useSearchParams).
export default async function RecruiterDrivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <ApplicantsBoard driveId={id} />
    </Suspense>
  );
}
