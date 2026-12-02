'use client';

import { Button, EmptyState, ErrorState, Skeleton, Tag } from '@tnp/ui';
import { format } from 'date-fns';
import Link from 'next/link';
import { DRIVE_STATUS_LABEL } from '@/features/drives/labels';
import { errorMessage } from '@/features/auth/errors';
import { useMyDrives } from '../api';

const when = (iso: string | null) => (iso ? format(new Date(iso), 'd MMM yyyy, HH:mm') : '—');

/** The drives the college gave this company user. Nothing else is reachable from here. */
export function DrivesList({ heading }: { heading: string }) {
  const drives = useMyDrives();

  if (drives.isError) {
    return (
      <ErrorState
        title="Your drives could not be loaded"
        description={errorMessage(drives.error)}
        action={
          <Button variant="secondary" onClick={() => void drives.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="type-headline text-ink">{heading}</h1>

      {drives.isPending && (
        <div className="flex flex-col gap-3" aria-busy>
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      )}

      {drives.data?.length === 0 && (
        <EmptyState
          title="No drives yet"
          description="The college’s T&P cell gives you access to a drive when it is ready. It appears here as soon as they do."
        />
      )}

      {drives.data && drives.data.length > 0 && (
        <ul className="flex flex-col gap-3">
          {drives.data.map((drive) => (
            <li key={drive.id} className="rounded-sheet border border-line p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <Link
                    href={`/recruiter/drives/${drive.id}`}
                    className="type-title text-ink underline-offset-[3px] hover:underline focus-visible:outline-2 focus-visible:outline-ink"
                  >
                    {drive.title}
                  </Link>
                  <p className="type-body-dense text-ink-muted">
                    {drive.institutionName}
                    {drive.location && ` · ${drive.location}`}
                  </p>
                </div>
                <Tag>{DRIVE_STATUS_LABEL[drive.status]}</Tag>
              </div>
              <dl className="mt-3 grid gap-x-8 sm:grid-cols-3">
                {[
                  { label: 'Applicants', value: String(drive.applicantCount) },
                  { label: 'Rounds', value: String(drive.rounds.length) },
                  { label: 'Registration closes', value: when(drive.registrationClosesAt) },
                ].map((figure) => (
                  <div
                    key={figure.label}
                    className="flex items-baseline justify-between gap-4 border-b border-line py-1.5 last:border-0 sm:border-0"
                  >
                    <dt className="type-body-dense text-ink-muted">{figure.label}</dt>
                    <dd className="type-figure text-ink">{figure.value}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
