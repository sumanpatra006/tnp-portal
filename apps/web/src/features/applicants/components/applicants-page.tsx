'use client';

import { Skeleton } from '@tnp/ui';
import dynamic from 'next/dynamic';

// The board (table, tabs, panels) loads after the page shell, keeping first load light.
const ApplicantsBoard = dynamic(() => import('./applicants-board').then((m) => m.ApplicantsBoard), {
  loading: () => (
    <div className="flex flex-col gap-4" aria-busy>
      <Skeleton className="h-12 w-1/3" />
      <Skeleton className="h-96 w-full" />
    </div>
  ),
});

export function ApplicantsPage({ driveId }: { driveId: string }) {
  return <ApplicantsBoard driveId={driveId} />;
}
