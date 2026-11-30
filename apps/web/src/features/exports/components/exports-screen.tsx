'use client';

import type { ExportJobDto } from '@tnp/shared';
import { Button, EmptyState, ErrorState, Skeleton, Tag, toast } from '@tnp/ui';
import { DownloadIcon } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '@/features/auth/errors';
import { exportDownloadUrl, useExports } from '../api';

const TYPE_LABEL: Record<ExportJobDto['type'], string> = {
  applicants: 'All applicants',
  interested: 'Interested',
  shortlisted: 'Shortlisted',
  selected: 'Selected',
  students: 'Students',
};

const STATUS: Record<ExportJobDto['status'], { label: string; tone: 'muted' | 'ok' | 'bad' }> = {
  QUEUED: { label: 'Waiting', tone: 'muted' },
  BUILDING: { label: 'Building', tone: 'muted' },
  READY: { label: 'Ready', tone: 'ok' },
  FAILED: { label: 'Failed', tone: 'bad' },
};

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

/** The link is short-lived, so it is fetched on the click rather than rendered into the page. */
function DownloadButton({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      window.location.href = await exportDownloadUrl(id);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button
      size="sm"
      variant="secondary"
      icon={DownloadIcon}
      loading={busy}
      onClick={() => void download()}
    >
      Download
    </Button>
  );
}

export function ExportsScreen() {
  const exports = useExports();

  if (exports.isError) {
    return (
      <ErrorState
        title="The exports could not be loaded"
        description={errorMessage(exports.error)}
        action={
          <Button variant="secondary" onClick={() => void exports.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }

  const jobs = exports.data?.data ?? [];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="type-headline text-ink">Exports</h1>
        <p className="max-w-measure type-body text-ink-muted">
          Lists your college has asked for. A file is built in the background, and its download link
          is good for ten minutes each time you ask for one.
        </p>
      </header>

      {exports.isPending ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <EmptyState
          title="No exports yet"
          description="Export an applicant list from a drive, or the student list, and it will be kept here."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {jobs.map((job) => (
            <li
              key={job.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-sheet border border-line bg-surface p-4"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <p className="type-label text-ink">
                  {TYPE_LABEL[job.type]}
                  {job.driveTitle ? ` · ${job.driveTitle}` : ''}
                  {` · ${job.format.toUpperCase()}`}
                </p>
                <p className="type-body-dense text-ink-muted">
                  {when(job.createdAt)}
                  {job.rowCount === null ? '' : ` · ${job.rowCount.toLocaleString('en-IN')} rows`}
                  {job.includePii ? ' · with personal details' : ''}
                </p>
                {job.failureReason && (
                  <p className="type-body-dense text-danger">{job.failureReason}</p>
                )}
              </div>
              <div className="flex items-center gap-3">
                <Tag>{STATUS[job.status].label}</Tag>
                {job.status === 'READY' && <DownloadButton id={job.id} />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
