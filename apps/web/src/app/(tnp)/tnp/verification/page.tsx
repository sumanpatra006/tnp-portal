import type { Metadata } from 'next';
import { Suspense } from 'react';
import { VerificationScreen } from '@/features/verification/components/verification-screen';

export const metadata: Metadata = { title: 'Verification' };

// The screen keeps its filters and the open student in the URL (useSearchParams).
export default function VerificationPage() {
  return (
    <Suspense>
      <VerificationScreen />
    </Suspense>
  );
}
