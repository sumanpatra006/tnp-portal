'use client';

import type { DriveListItem, DriveStatus } from '@tnp/shared';
import {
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
  Tag,
  type DataTableColumn,
} from '@tnp/ui';
import { CalendarDaysIcon, PlusIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId } from 'react';
import { errorMessage } from '@/features/auth/errors';
import { formatLpa } from '@/lib/money';
import { useTableState } from '@/lib/use-table-state';
import { useDrives } from '../api';
import { DRIVE_STATUS_LABEL, DRIVE_TYPE_LABEL } from '../labels';

const ALL = 'all';
const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

const columns: DataTableColumn<DriveListItem>[] = [
  {
    id: 'drive',
    header: 'Drive',
    enableSorting: false,
    meta: { label: 'Drive' },
    cell: ({ row: { original: d } }) => (
      <div className="flex min-w-0 flex-col">
        <Link
          href={`/tnp/drives/${d.id}`}
          className="self-start font-semibold text-ink underline-offset-[3px] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {d.title}
        </Link>
        <span className="text-ink-muted">{d.company.name}</span>
      </div>
    ),
  },
  {
    id: 'status',
    header: 'Status',
    enableSorting: false,
    meta: { label: 'Status' },
    cell: ({ row }) => <Tag>{DRIVE_STATUS_LABEL[row.original.status]}</Tag>,
  },
  {
    id: 'type',
    header: 'Kind',
    enableSorting: false,
    meta: { label: 'Kind' },
    cell: ({ row }) => DRIVE_TYPE_LABEL[row.original.type],
  },
  {
    id: 'closes',
    header: 'Registration closes',
    enableSorting: false,
    meta: { label: 'Registration closes' },
    cell: ({ row }) => (
      <span className="whitespace-nowrap tabular-nums">
        {row.original.registrationClosesAt ? day(row.original.registrationClosesAt) : '—'}
      </span>
    ),
  },
  {
    id: 'ctc',
    header: 'Best CTC',
    enableSorting: false,
    meta: { label: 'Best CTC', numeric: true },
    cell: ({ row }) =>
      row.original.maxCtcPaise === null ? '—' : formatLpa(row.original.maxCtcPaise),
  },
  {
    id: 'roles',
    header: 'Roles',
    enableSorting: false,
    meta: { label: 'Roles', numeric: true },
    cell: ({ row }) => row.original.roleCount,
  },
];

export function DrivesScreen() {
  const router = useRouter();
  const statusId = useId();
  const { view, query, filters, setFilter } = useTableState({
    sortable: [] as const,
    filters: ['status'] as const,
    hideable: ['type', 'closes', 'ctc', 'roles'],
  });
  const drives = useDrives({ status: filters.status, cursor: query.cursor, limit: query.limit });

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-2">
          <h1 className="type-headline text-ink">Drives</h1>
          <p className="max-w-measure type-body text-ink-muted">
            Every recruitment drive, from draft to closed.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" asChild>
            <Link href="/tnp/calendar">
              <CalendarDaysIcon aria-hidden />
              Calendar
            </Link>
          </Button>
          <Button asChild>
            <Link href="/tnp/drives/new">
              <PlusIcon aria-hidden />
              New drive
            </Link>
          </Button>
        </div>
      </header>
      <DataTable
        caption="Drives"
        columns={columns}
        data={drives.data?.data ?? []}
        getRowId={(d) => d.id}
        nextCursor={drives.data?.nextCursor ?? null}
        view={view}
        isLoading={drives.isPending}
        isError={drives.isError}
        onRowClick={(d) => router.push(`/tnp/drives/${d.id}`)}
        toolbar={
          <div className="flex flex-col gap-1">
            <Label htmlFor={statusId}>Status</Label>
            <Select
              value={filters.status ?? ALL}
              onValueChange={(v) => setFilter('status', v === ALL ? undefined : v)}
            >
              <SelectTrigger id={statusId} className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All statuses</SelectItem>
                {(Object.keys(DRIVE_STATUS_LABEL) as DriveStatus[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {DRIVE_STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
        empty={
          <EmptyState
            title={filters.status ? 'No drives with this status' : 'No drives yet'}
            description={
              filters.status
                ? 'Choose another status, or All statuses.'
                : 'Create the first drive: pick the company, add roles, set who can apply.'
            }
          />
        }
        error={
          <ErrorState
            title="The drives could not be loaded"
            description={errorMessage(drives.error)}
            action={
              <Button variant="secondary" onClick={() => void drives.refetch()}>
                Try again
              </Button>
            }
          />
        }
      />
    </div>
  );
}
