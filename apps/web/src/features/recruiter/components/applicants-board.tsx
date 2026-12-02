'use client';

import type { DriveApplicant, OfferSubmissionDto } from '@tnp/shared';
import {
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  Skeleton,
  Tag,
  type DataTableColumn,
} from '@tnp/ui';
import { ArrowLeftIcon, FileTextIcon, SendIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { OUTCOME_LABEL } from '@/features/applicants/labels';
import { APPLICATION_STATUS_LABEL } from '@/features/applications/labels';
import { errorMessage } from '@/features/auth/errors';
import { DRIVE_STATUS_LABEL } from '@/features/drives/labels';
import { ApiError } from '@/lib/api';
import { useTableState } from '@/lib/use-table-state';
import { resumeUrl, useMyDrive, useMySubmissions, useRecruiterApplicants } from '../api';

// Loaded when used: the offer form and the ZIP panel.
const OfferPanel = dynamic(() => import('./offer-panel').then((m) => m.OfferPanel));
const BulkResult = dynamic(() => import('./bulk-result').then((m) => m.BulkResult));
const ResumeZip = dynamic(() => import('./resume-zip').then((m) => m.ResumeZip));

const ALL = 'all';

const SUBMISSION_LABEL: Record<OfferSubmissionDto['status'], string> = {
  PENDING: 'With T&P',
  APPROVED: 'Released',
  REJECTED: 'Sent back',
};

/** Opens the résumé the applicant froze when they applied, in a new tab. */
async function openResume(applicationId: string, fail: (message: string) => void) {
  // Opened first, then pointed at the link: a tab opened after an await is a pop-up.
  const tab = window.open('', '_blank');
  try {
    const url = await resumeUrl(applicationId);
    if (tab) tab.location.href = url;
    else window.location.assign(url);
  } catch (error) {
    tab?.close();
    fail(error instanceof ApiError ? error.message : errorMessage(error));
  }
}

/**
 * One assigned drive: who applied, where each applicant stands, and the company's own actions —
 * round results, résumés and offer paperwork. Everything here is scoped to this drive by the API.
 */
export function ApplicantsBoard({ driveId }: { driveId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const drive = useMyDrive(driveId);
  const submissions = useMySubmissions(driveId);
  const [offering, setOffering] = useState<DriveApplicant>();
  const [alert, setAlert] = useState<string>();
  const { view, query } = useTableState({
    sortable: [] as const,
    filters: [] as const,
    hideable: ['department', 'cgpa', 'role', 'result', 'offer'],
  });
  const round = params.get('round') ?? ALL;
  const roundId = round === ALL ? undefined : round;
  const applicants = useRecruiterApplicants(driveId, {
    roundId,
    cursor: query.cursor,
    limit: query.limit,
  });
  const d = drive.data;
  const a = applicants.data;
  const inProgress = d?.status === 'IN_PROGRESS';
  const byApplication = new Map(
    (submissions.data ?? []).map((s): [string, OfferSubmissionDto] => [s.applicationId, s]),
  );

  const pickRound = (id: string) => {
    const next = new URLSearchParams(params);
    next.delete('cursor');
    next.delete('back');
    if (id === ALL) next.delete('round');
    else next.set('round', id);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const columns: DataTableColumn<DriveApplicant>[] = [
    {
      id: 'student',
      header: 'Applicant',
      enableSorting: false,
      meta: { label: 'Applicant' },
      cell: ({ row: { original: r } }) => (
        <div className="flex min-w-0 flex-col">
          <span className="font-semibold text-ink">{r.student.name}</span>
          <span className="text-ink-muted tabular-nums">{r.student.regNo}</span>
        </div>
      ),
    },
    {
      id: 'department',
      header: 'Department',
      enableSorting: false,
      meta: { label: 'Department' },
      cell: ({ row }) => row.original.student.departmentCode,
    },
    {
      id: 'cgpa',
      header: 'CGPA',
      enableSorting: false,
      meta: { label: 'CGPA', numeric: true },
      cell: ({ row }) => row.original.student.cgpa?.toFixed(2) ?? '—',
    },
    {
      id: 'role',
      header: 'Role',
      enableSorting: false,
      meta: { label: 'Role' },
      cell: ({ row }) => row.original.jobProfile.title,
    },
    {
      id: 'status',
      header: 'Status',
      enableSorting: false,
      meta: { label: 'Status' },
      cell: ({ row }) => APPLICATION_STATUS_LABEL[row.original.status],
    },
    ...(roundId
      ? [
          {
            id: 'result',
            header: 'This round',
            enableSorting: false,
            meta: { label: 'This round' },
            cell: ({ row }) => {
              const result = row.original.results.find((x) => x.roundId === roundId);
              return result
                ? OUTCOME_LABEL[result.outcome]
                : row.original.currentRoundId === roundId
                  ? 'Waiting'
                  : '—';
            },
          } satisfies DataTableColumn<DriveApplicant>,
        ]
      : []),
    {
      id: 'resume',
      header: 'Résumé',
      enableSorting: false,
      meta: { label: 'Résumé' },
      cell: ({ row: { original: r } }) => (
        <Button
          size="sm"
          variant="ghost"
          icon={FileTextIcon}
          onClick={() => void openResume(r.id, setAlert)}
        >
          Open<span className="sr-only"> {r.student.name}’s résumé</span>
        </Button>
      ),
    },
    {
      id: 'offer',
      header: 'Offer',
      enableSorting: false,
      meta: { label: 'Offer' },
      cell: ({ row: { original: r } }) => {
        const sent = byApplication.get(r.id);
        if (sent) return SUBMISSION_LABEL[sent.status];
        if (r.status !== 'SELECTED') return '—';
        return (
          <Button size="sm" variant="secondary" icon={SendIcon} onClick={() => setOffering(r)}>
            Send offer<span className="sr-only"> for {r.student.name}</span>
          </Button>
        );
      },
    },
  ];

  if (drive.isError) {
    const gone = drive.error instanceof ApiError && drive.error.status === 404;
    return (
      <ErrorState
        title={gone ? 'This drive is not shared with you' : 'This drive could not be loaded'}
        description={
          gone
            ? 'Ask the college’s T&P cell to share it with your account.'
            : errorMessage(drive.error)
        }
        action={
          gone ? undefined : (
            <Button variant="secondary" onClick={() => void drive.refetch()}>
              Try again
            </Button>
          )
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link
          href="/recruiter/drives"
          className="inline-flex min-h-11 items-center gap-1 self-start type-body-dense text-ink underline-offset-[3px] hover:underline focus-visible:outline-2 focus-visible:outline-ink"
        >
          <ArrowLeftIcon aria-hidden className="size-4" /> Your drives
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-2">
            {d ? (
              <>
                <h1 className="type-headline text-ink">{d.title}</h1>
                <p className="flex flex-wrap items-center gap-2 type-body text-ink-muted">
                  {d.institutionName}
                  {d.location && ` · ${d.location}`}
                  <Tag>{DRIVE_STATUS_LABEL[d.status]}</Tag>
                </p>
              </>
            ) : (
              <>
                <Skeleton className="h-9 w-72" />
                <Skeleton className="h-5 w-56" />
              </>
            )}
          </div>
          <ResumeZip driveId={driveId} />
        </div>
        {d && !inProgress && (
          <p className="type-body-dense text-ink-muted">
            Results can be recorded while the rounds are in progress. The T&amp;P cell starts them
            once registration closes.
          </p>
        )}
      </div>

      <nav aria-label="Rounds" className="-mx-4 overflow-x-auto px-4">
        <ul className="flex gap-1 border-b border-line">
          {[
            { id: ALL, label: 'All applicants', count: a?.total },
            ...(a?.rounds ?? []).map((r) => ({
              id: r.id,
              label: `${r.sequence}. ${r.name}`,
              count: r.waiting,
            })),
          ].map((tab) => (
            <li key={tab.id}>
              <button
                type="button"
                aria-current={round === tab.id ? 'page' : undefined}
                onClick={() => pickRound(tab.id)}
                className="-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 border-transparent px-3 whitespace-nowrap type-label text-ink-muted hover:text-ink aria-[current=page]:border-ink aria-[current=page]:text-ink focus-visible:outline-2 focus-visible:outline-ink"
              >
                {tab.label}
                {tab.count !== undefined && (
                  <span className="tabular-nums text-ink-muted">
                    {tab.id === ALL ? tab.count : `${tab.count} waiting`}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {alert && (
        <p role="alert" className="type-body-dense text-danger">
          {alert}
        </p>
      )}

      <DataTable
        caption={roundId ? 'Applicants in this round' : 'All applicants'}
        columns={columns}
        data={a?.data ?? []}
        getRowId={(r) => r.id}
        nextCursor={a?.nextCursor ?? null}
        view={view}
        isLoading={applicants.isPending}
        isError={applicants.isError}
        bulkActions={
          roundId && inProgress
            ? (selected, clear) => (
                <BulkResult driveId={driveId} roundId={roundId} rows={selected} clear={clear} />
              )
            : undefined
        }
        empty={
          <EmptyState
            title={roundId ? 'Nobody in this round' : 'No applicants yet'}
            description={
              roundId
                ? 'Applicants appear here once they qualify the round before.'
                : 'Students who apply to this drive show up here.'
            }
          />
        }
        error={
          <ErrorState
            title="The applicants could not be loaded"
            description={errorMessage(applicants.error)}
            action={
              <Button variant="secondary" onClick={() => void applicants.refetch()}>
                Try again
              </Button>
            }
          />
        }
      />

      {offering && (
        <OfferPanel
          driveId={driveId}
          applicant={offering}
          defaultCtcPaise={
            d?.jobProfiles.find((p) => p.id === offering.jobProfile.id)?.ctcPaise ?? null
          }
          onClose={() => setOffering(undefined)}
        />
      )}
    </div>
  );
}
