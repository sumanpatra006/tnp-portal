'use client';

import type { VerificationQueueItem, VerificationStatus } from '@tnp/shared';
import {
  ArchAvatar,
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StoleStatusColumn,
  type DataTableColumn,
} from '@tnp/ui';
import { DownloadIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useMemo, useState } from 'react';
import { useCan } from '@/features/auth/can';
import { errorMessage } from '@/features/auth/errors';
import { useDepartments } from '@/features/onboarding/api';
import { STATUS_LABEL } from '@/features/profile/labels';
import { useTableState } from '@/lib/use-table-state';
import { useQueue } from '../api';
import { isTyping } from '../shortcuts';

// Loaded when used: the review panel (viewer, review forms) and the bulk confirmation.
const ReviewPanel = dynamic(() => import('./review-panel').then((m) => m.ReviewPanel));
const BulkVerify = dynamic(() => import('./bulk-verify').then((m) => m.BulkVerify));
// Loaded when the dialog opens: the column list and its form.
const ExportDialog = dynamic(() =>
  import('@/features/exports/components/export-dialog').then((m) => m.ExportDialog),
);
const STATUSES = Object.keys(STATUS_LABEL) as VerificationStatus[];
const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

const ALL = 'all';

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-56">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([v, text]) => (
            <SelectItem key={v} value={v}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function ProfilesTab() {
  const [exporting, setExporting] = useState(false);
  const canExport = useCan('export:create');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { view, query, filters, setFilter } = useTableState({
    sortable: [] as const,
    filters: ['status', 'departmentId', 'graduationYear'] as const,
    hideable: ['department', 'batch', 'submitted', 'pending'],
  });
  const status = filters.status ?? 'SUBMITTED';
  const queue = useQueue({
    status,
    departmentId: filters.departmentId,
    graduationYear: filters.graduationYear,
    cursor: query.cursor,
    limit: query.limit,
  });
  const departments = useDepartments();
  const rows = useMemo(() => queue.data?.data ?? [], [queue.data]);
  const open = params.get('student') ?? undefined;

  const openStudent = (id: string | undefined) => {
    const next = new URLSearchParams(params);
    if (id) next.set('student', id);
    else next.delete('student');
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  /** The row `step` away from the open one (the first row when none is open). */
  const neighbour = (step: 1 | -1) => {
    const at = rows.findIndex((r) => r.id === open);
    if (at === -1) return rows[0]?.id;
    return rows[at + step]?.id ?? rows[at]?.id;
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event)) return;
      const key = event.key.toLowerCase();
      if (key === 'j' || key === 'k') {
        event.preventDefault();
        const id = neighbour(key === 'j' ? 1 : -1);
        if (id) openStudent(id);
      } else if (event.key === 'Escape' && open) {
        openStudent(undefined);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Keep the open row in view as J/K move through the list.
  useEffect(() => {
    if (open)
      document
        .querySelector(`[data-row-id="${CSS.escape(open)}"]`)
        ?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  const columns: DataTableColumn<VerificationQueueItem>[] = [
    {
      id: 'student',
      header: 'Student',
      enableSorting: false,
      meta: { label: 'Student' },
      cell: ({ row: { original: r } }) => (
        <div className="flex items-center gap-3">
          <StoleStatusColumn
            stage={r.verificationStatus === 'VERIFIED' ? 'verified' : 'draft'}
            label={STATUS_LABEL[r.verificationStatus]}
          />
          <ArchAvatar name={r.name} size={32} />
          <div className="flex min-w-0 flex-col">
            <button
              type="button"
              onClick={() => openStudent(r.id)}
              className="self-start text-left font-semibold text-ink underline-offset-[3px] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {r.name}
            </button>
            <span className="text-ink-muted tabular-nums">{r.regNo}</span>
          </div>
        </div>
      ),
    },
    {
      id: 'department',
      header: 'Department',
      enableSorting: false,
      meta: { label: 'Department' },
      cell: ({ row }) => row.original.department.code,
    },
    {
      id: 'batch',
      header: 'Batch',
      enableSorting: false,
      meta: { label: 'Batch', numeric: true },
      cell: ({ row }) => row.original.graduationYear,
    },
    {
      id: 'submitted',
      header: 'Submitted',
      enableSorting: false,
      meta: { label: 'Submitted' },
      cell: ({ row }) => (
        <span className="whitespace-nowrap tabular-nums">
          {row.original.submittedAt ? day(row.original.submittedAt) : '—'}
        </span>
      ),
    },
    {
      id: 'pending',
      header: 'Documents to review',
      enableSorting: false,
      meta: { label: 'Documents to review', numeric: true },
      cell: ({ row }) => row.original.pendingDocuments,
    },
  ];

  const thisYear = new Date().getFullYear();
  const toolbar = (
    <div className="flex flex-wrap items-end gap-3">
      <FilterSelect
        label="Status"
        value={status}
        onChange={(v) => setFilter('status', v === 'SUBMITTED' ? undefined : v)}
        options={STATUSES.map((s) => [s, STATUS_LABEL[s]])}
      />
      <FilterSelect
        label="Department"
        value={filters.departmentId ?? ALL}
        onChange={(v) => setFilter('departmentId', v === ALL ? undefined : v)}
        options={[
          [ALL, 'All departments'],
          ...(departments.data ?? []).map((d): [string, string] => [d.id, d.code]),
        ]}
      />
      <FilterSelect
        label="Batch"
        value={filters.graduationYear ?? ALL}
        onChange={(v) => setFilter('graduationYear', v === ALL ? undefined : v)}
        options={[
          [ALL, 'All batches'],
          ...Array.from({ length: 6 }, (_, i): [string, string] => [
            String(thisYear - 1 + i),
            String(thisYear - 1 + i),
          ]),
        ]}
      />
      {canExport && (
        <Button variant="secondary" icon={DownloadIcon} onClick={() => setExporting(true)}>
          Export
        </Button>
      )}
    </div>
  );

  return (
    <div className={open ? 'grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-start' : ''}>
      {exporting && <ExportDialog open={exporting} onOpenChange={setExporting} />}
      <DataTable
        caption="Profiles to verify"
        columns={columns}
        data={rows}
        getRowId={(r) => r.id}
        nextCursor={queue.data?.nextCursor ?? null}
        view={view}
        isLoading={queue.isPending}
        isError={queue.isError}
        toolbar={toolbar}
        activeRowId={open}
        onRowClick={(r) => openStudent(r.id)}
        bulkActions={(selected, clear) => <BulkVerify rows={selected} clear={clear} />}
        empty={
          <EmptyState
            title="Nothing to verify"
            description={
              status === 'SUBMITTED'
                ? 'No profile is waiting for review. Submitted profiles appear here.'
                : 'No profiles match these filters.'
            }
          />
        }
        error={
          <ErrorState
            title="The queue could not be loaded"
            description={errorMessage(queue.error)}
            action={
              <Button variant="secondary" onClick={() => void queue.refetch()}>
                Try again
              </Button>
            }
          />
        }
      />
      {open && (
        <ReviewPanel
          key={open}
          id={open}
          onClose={() => openStudent(undefined)}
          onDecided={() => {
            const at = rows.findIndex((r) => r.id === open);
            openStudent(rows[at + 1]?.id ?? rows[at - 1]?.id);
          }}
        />
      )}
    </div>
  );
}
