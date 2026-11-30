'use client';

import type { DriveApplicant, OfferDto } from '@tnp/shared';
import {
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  Skeleton,
  StoleStatusColumn,
  Tag,
  type DataTableColumn,
} from '@tnp/ui';
import { ArrowLeftIcon, DownloadIcon, SendIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import {
  APPLICATION_STATUS_LABEL,
  OFFER_STATUS_LABEL,
  stageOf,
} from '@/features/applications/labels';
import { FormAlert } from '@/features/auth/components/form-alert';
import { useCan } from '@/features/auth/can';
import { errorMessage } from '@/features/auth/errors';
import { DRIVE_STATUS_LABEL } from '@/features/drives/labels';
import { useTableState } from '@/lib/use-table-state';
import { useApplicants, useDrive, useDriveOffers } from '../api';
import { OUTCOME_LABEL } from '../labels';

// Loaded when used: the CSV panel and the offer form.
const ResultsImport = dynamic(() => import('./results-import').then((m) => m.ResultsImport));
const OfferSheet = dynamic(() => import('./offer-sheet').then((m) => m.OfferSheet));
const BulkResult = dynamic(() => import('./bulk-result').then((m) => m.BulkResult));
const StartRounds = dynamic(() => import('./start-rounds').then((m) => m.StartRounds));
// Loaded when the dialog opens: the column list and its form.
const ExportDialog = dynamic(() =>
  import('@/features/exports/components/export-dialog').then((m) => m.ExportDialog),
);

const ALL = 'all';

export function ApplicantsBoard({ driveId }: { driveId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const drive = useDrive(driveId);
  const offers = useDriveOffers(driveId);
  const [offering, setOffering] = useState<DriveApplicant>();
  const [exporting, setExporting] = useState(false);
  const canExport = useCan('export:create');
  const { view, query } = useTableState({
    sortable: [] as const,
    filters: [] as const,
    hideable: ['department', 'cgpa', 'role', 'result', 'offer'],
  });
  const round = params.get('round') ?? ALL;
  const roundId = round === ALL ? undefined : round;
  const applicants = useApplicants(driveId, { roundId, cursor: query.cursor, limit: query.limit });
  const d = drive.data;
  const a = applicants.data;
  const inProgress = d?.status === 'IN_PROGRESS';
  const offerByApplication = new Map(
    (offers.data ?? []).map((o): [string, OfferDto] => [o.applicationId, o]),
  );
  const canOffer = Array.isArray(offers.data);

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
      header: 'Student',
      enableSorting: false,
      meta: { label: 'Student' },
      cell: ({ row: { original: r } }) => (
        <div className="flex items-center gap-3">
          <StoleStatusColumn
            stage={stageOf(r.status, offerByApplication.get(r.id)?.status)}
            label={APPLICATION_STATUS_LABEL[r.status]}
          />
          <div className="flex min-w-0 flex-col">
            <span className="font-semibold text-ink">{r.student.name}</span>
            <span className="text-ink-muted tabular-nums">{r.student.regNo}</span>
          </div>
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
              const r = row.original.results.find((x) => x.roundId === roundId);
              return r
                ? OUTCOME_LABEL[r.outcome]
                : row.original.currentRoundId === roundId
                  ? 'Waiting'
                  : '—';
            },
          } satisfies DataTableColumn<DriveApplicant>,
        ]
      : []),
    ...(canOffer
      ? [
          {
            id: 'offer',
            header: 'Offer',
            enableSorting: false,
            meta: { label: 'Offer' },
            cell: ({ row: { original: r } }) => {
              const offer = offerByApplication.get(r.id);
              if (offer) return OFFER_STATUS_LABEL[offer.status];
              if (r.status !== 'SELECTED') return '—';
              return (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={SendIcon}
                  onClick={() => setOffering(r)}
                >
                  Make offer<span className="sr-only"> to {r.student.name}</span>
                </Button>
              );
            },
          } satisfies DataTableColumn<DriveApplicant>,
        ]
      : []),
  ];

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

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link
          href={`/tnp/drives/${driveId}`}
          className="inline-flex min-h-11 items-center gap-1 self-start type-body-dense text-ink underline-offset-[3px] hover:underline focus-visible:outline-2 focus-visible:outline-ink"
        >
          <ArrowLeftIcon aria-hidden className="size-4" /> Drive overview
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-2">
            <h1 className="type-headline text-ink">Applicants</h1>
            {d ? (
              <p className="flex flex-wrap items-center gap-2 type-body text-ink-muted">
                {d.title} · {d.company.name} <Tag>{DRIVE_STATUS_LABEL[d.status]}</Tag>
              </p>
            ) : (
              <Skeleton className="h-6 w-64" />
            )}
          </div>
          <div className="flex items-center gap-2">
            {canExport && (
              <Button variant="secondary" icon={DownloadIcon} onClick={() => setExporting(true)}>
                Export
              </Button>
            )}
            {d?.status === 'REGISTRATION_CLOSED' && <StartRounds driveId={driveId} />}
          </div>
        </div>
        {d && !inProgress && d.status !== 'RESULTS_DECLARED' && d.status !== 'CLOSED' && (
          <p className="type-body-dense text-ink-muted">
            Results are recorded once the rounds start, after registration closes.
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

      {exporting && <ExportDialog open={exporting} onOpenChange={setExporting} driveId={driveId} />}

      {roundId && inProgress && <ResultsImport roundId={roundId} driveId={driveId} />}
      {offers.isError && <FormAlert>{errorMessage(offers.error)}</FormAlert>}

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
                : 'Students who apply show up here.'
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
        <OfferSheet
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
