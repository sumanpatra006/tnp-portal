'use client';

import { Button, ErrorState, Skeleton } from '@tnp/ui';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { errorMessage } from '@/features/auth/errors';
import { useDrive } from '../api';

const loading = () => (
  <div className="flex flex-col gap-4" aria-busy>
    <Skeleton className="h-12 w-1/3" />
    <Skeleton className="h-96 w-full" />
  </div>
);

// Loaded on its own: the builder carries the shared schemas (zod) for its checks.
const DriveBuilder = dynamic(() => import('./builder/drive-builder').then((m) => m.DriveBuilder), {
  loading,
});

export function NewDrive() {
  return <DriveBuilder />;
}

/** The builder for a draft; a published drive is changed from its overview. */
export function EditDrive({ id }: { id: string }) {
  const drive = useDrive(id);
  if (drive.isPending) return loading();
  if (drive.isError) {
    return (
      <ErrorState
        title="This drive could not be loaded"
        description={errorMessage(drive.error)}
        action={
          <Button variant="secondary" onClick={() => void drive.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  if (drive.data.status !== 'DRAFT') {
    return (
      <ErrorState
        title="This drive is already published"
        description="Only drafts open in the builder."
        action={
          <Button variant="secondary" asChild>
            <Link href={`/tnp/drives/${id}`}>Go to the drive</Link>
          </Button>
        }
      />
    );
  }
  return <DriveBuilder key={drive.data.id} drive={drive.data} />;
}
