'use client';

import type { PublicShareDto, ShareApplicant } from '@tnp/shared';
import { Button, EmptyState, ErrorState, Skeleton, Tag } from '@tnp/ui';
import { format } from 'date-fns';
import { APPLICATION_STATUS_LABEL } from '@/features/applications/labels';
import { DRIVE_STATUS_LABEL } from '@/features/drives/labels';
import { ApiError } from '@/lib/api';
import { errorMessage } from '@/features/auth/errors';
import { SHARE_REFRESH_MS, usePublicShare } from '../api';

const HIDDEN = '—';

const MASKED_LABEL: Record<string, string> = {
  name: 'names',
  regNo: 'registration numbers',
  cgpa: 'CGPA',
};

/** "names and registration numbers", as a sentence reads. */
function maskedSentence(fields: readonly string[]) {
  const words = fields.map((f) => MASKED_LABEL[f] ?? f);
  if (words.length <= 1) return words[0] ?? '';
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

const COLUMNS = [
  { key: 'waiting', header: 'Waiting' },
  { key: 'qualified', header: 'Qualified' },
  { key: 'out', header: 'Not through' },
] as const;

function Rounds({ rounds }: { rounds: PublicShareDto['rounds'] }) {
  if (rounds.length === 0) {
    return (
      <p className="type-body text-ink-muted">
        This drive has no rounds yet. Counts appear here once T&amp;P adds them.
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-3">
      {rounds.map((round) => (
        <li key={round.sequence} className="rounded-sheet border border-line p-4">
          <p className="type-label text-ink-muted">Round {round.sequence}</p>
          <h3 className="type-title text-ink">{round.name}</h3>
          <dl className="mt-2">
            {COLUMNS.map((column) => (
              <div
                key={column.key}
                className="flex items-baseline justify-between gap-4 border-b border-line py-1 last:border-0"
              >
                <dt className="type-body-dense text-ink-muted">{column.header}</dt>
                <dd className="type-figure text-ink">{round[column.key]}</dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  );
}

const cells = (a: ShareApplicant) => [
  a.name ?? HIDDEN,
  a.regNo ?? HIDDEN,
  a.departmentCode,
  a.cgpa?.toFixed(2) ?? HIDDEN,
  APPLICATION_STATUS_LABEL[a.status],
  a.currentRound ?? HIDDEN,
];

const HEADERS = ['Student', 'Registration no.', 'Department', 'CGPA', 'Status', 'Current round'];

function Applicants({ applicants, total }: { applicants: ShareApplicant[]; total: number }) {
  if (applicants.length === 0) {
    return (
      <EmptyState
        headingLevel={3}
        title="No applicants yet"
        description="Students who apply to this drive appear here as the rounds progress."
      />
    );
  }
  return (
    <>
      <table className="hidden w-full type-body-dense md:table">
        <caption className="sr-only">
          Applicants to this drive, {applicants.length} of {total}
        </caption>
        <thead>
          <tr className="border-b border-line bg-surface-raised">
            {HEADERS.map((header) => (
              <th key={header} scope="col" className="px-3 py-2 text-left type-label text-ink">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {applicants.map((a) => {
            const [first, ...rest] = cells(a);
            return (
              <tr key={a.id} className="border-b border-line last:border-0 hover:bg-surface-raised">
                <th scope="row" className="px-3 py-2 text-left font-normal text-ink">
                  {first}
                </th>
                {rest.map((value, i) => (
                  <td key={HEADERS[i + 1]} className="px-3 py-2 text-ink">
                    {value}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>

      <ul className="flex flex-col gap-3 md:hidden">
        {applicants.map((a) => {
          const row = cells(a);
          return (
            <li key={a.id} className="rounded-sheet border border-line p-3">
              <p className="type-label text-ink">{a.name ?? a.regNo ?? 'Applicant'}</p>
              <dl className="mt-1">
                {HEADERS.slice(1).map((header, i) => (
                  <div key={header} className="flex items-baseline justify-between gap-4 py-1">
                    <dt className="type-body-dense text-ink-muted">{header}</dt>
                    <dd className="type-body-dense text-ink">{row[i + 1]}</dd>
                  </div>
                ))}
              </dl>
            </li>
          );
        })}
      </ul>

      {applicants.length < total && (
        <p className="type-body-dense text-ink-muted">
          Showing the first {applicants.length} of {total} applicants.
        </p>
      )}
    </>
  );
}

/**
 * A share link's page: one drive's live progress, read-only, for a company that is not signed in.
 * It refreshes itself every 30 seconds and shows nothing the link's masked fields cover.
 */
export function ShareView({ token }: { token: string }) {
  const share = usePublicShare(token);
  const data = share.data;

  if (share.isError) {
    const gone = share.error instanceof ApiError && share.error.status === 404;
    return (
      <ErrorState
        title={gone ? 'This link is no longer available' : 'These figures could not be loaded'}
        description={
          gone
            ? 'The link has expired or was withdrawn. Ask the college’s T&P cell for a new one.'
            : errorMessage(share.error)
        }
        action={
          gone ? undefined : (
            <Button variant="secondary" onClick={() => void share.refetch()}>
              Try again
            </Button>
          )
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        {data ? (
          <>
            <p className="type-label text-ink-muted">{data.institutionName}</p>
            <h1 className="type-headline text-ink">{data.drive.title}</h1>
            <p className="flex flex-wrap items-center gap-2 type-body text-ink-muted">
              {data.drive.companyName}
              {data.drive.location && ` · ${data.drive.location}`}
              <Tag>{DRIVE_STATUS_LABEL[data.drive.status]}</Tag>
            </p>
          </>
        ) : (
          <>
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-9 w-72" />
            <Skeleton className="h-5 w-56" />
          </>
        )}
      </header>

      <section className="flex flex-col gap-4">
        <h2 className="type-title text-ink">Rounds</h2>
        {data ? (
          <Rounds rounds={data.rounds} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-36" />
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="type-title text-ink">Applicants</h2>
          {data && data.maskedFields.length > 0 && (
            <p className="type-body-dense text-ink-muted">
              Student {maskedSentence(data.maskedFields)} are hidden on this link.
            </p>
          )}
        </div>
        {data ? (
          <Applicants applicants={data.applicants} total={data.total} />
        ) : (
          <div className="flex flex-col gap-2" aria-hidden>
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-10" />
            ))}
          </div>
        )}
      </section>

      {/* No live region: a polite announcement twice a minute, forever, is noise. */}
      <p className="type-body-dense text-ink-muted">
        {data
          ? `Read-only. Updated at ${format(new Date(data.generatedAt), 'HH:mm')}; refreshes every ${SHARE_REFRESH_MS / 1000} seconds.`
          : 'Loading the latest figures…'}
      </p>
    </div>
  );
}
