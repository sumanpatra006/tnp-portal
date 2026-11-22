'use client';

import { Button, ErrorState, Skeleton, toast } from '@tnp/ui';
import { DownloadIcon, ExternalLinkIcon, PencilIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { errorMessage } from '@/features/auth/errors';
import { downloadUrl, useResume, useRetryResume } from '../api';

/** Sections a full resume has; the ones missing point the student back to their profile. */
const OPTIONAL_SECTIONS = [
  'Experience',
  'Projects',
  'Leadership and Activities',
  'Certifications',
  'Technical Skills',
];

const list = (items: string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

export function ResumeView() {
  const resume = useResume();
  const retry = useRetryResume();
  const [downloading, setDownloading] = useState(false);
  const r = resume.data;

  const download = async () => {
    setDownloading(true);
    try {
      const url = await downloadUrl();
      if (url) window.location.assign(url);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDownloading(false);
    }
  };

  const missing = r ? OPTIONAL_SECTIONS.filter((s) => !r.sections.includes(s)) : [];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-2">
          <h1 className="type-headline text-ink">Resume</h1>
          <p className="max-w-measure type-body text-ink-muted">
            Made from your profile in a standard one-page format that recruiters and their screening
            software can read. Change your profile to change it.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" asChild>
            <Link href="/student/profile">
              <PencilIcon aria-hidden />
              Edit profile
            </Link>
          </Button>
          {r?.status === 'READY' && (
            <Button icon={DownloadIcon} loading={downloading} onClick={() => void download()}>
              Download PDF
            </Button>
          )}
        </div>
      </header>

      {r && missing.length > 0 && (
        <p className="max-w-measure type-body-dense text-ink-muted">
          Not on your resume yet: {list(missing)}.{' '}
          <Link
            href="/student/profile"
            className="text-ink underline underline-offset-[3px] focus-visible:outline-2 focus-visible:outline-ink"
          >
            Add them in your profile
          </Link>
          .
        </p>
      )}

      {resume.isPending || r?.status === 'RENDERING' ? (
        <div className="flex flex-col gap-3" role="status" aria-live="polite">
          <p className="type-body text-ink-muted">Preparing your resume…</p>
          <Skeleton className="aspect-[210/297] w-full max-w-3xl" />
        </div>
      ) : resume.isError ? (
        <ErrorState
          title="Your resume could not be loaded"
          description={errorMessage(resume.error)}
          action={
            <Button variant="secondary" onClick={() => void resume.refetch()}>
              Try again
            </Button>
          }
        />
      ) : r?.status === 'FAILED' ? (
        <ErrorState
          title="Your resume could not be made"
          description="Something went wrong while making the PDF. Try again; if it keeps failing, tell your T&P cell."
          action={
            <Button variant="secondary" onClick={() => retry.mutate()} disabled={retry.isPending}>
              Try again
            </Button>
          }
        />
      ) : r?.url ? (
        <>
          {/* Phones rarely show a PDF inside a page, so they open it instead. */}
          <Button variant="secondary" asChild className="self-start md:hidden">
            <a href={r.url} target="_blank" rel="noopener noreferrer">
              <ExternalLinkIcon aria-hidden />
              Open your resume
            </a>
          </Button>
          <iframe
            src={r.url}
            title="Your resume (PDF)"
            className="hidden aspect-[210/297] w-full max-w-3xl rounded-sheet border border-line bg-surface md:block"
          />
        </>
      ) : null}
    </div>
  );
}
