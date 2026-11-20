'use client';

import {
  Button,
  createColumnHelper,
  DataTable,
  EmptyState,
  ErrorState,
  ArchAvatar,
  StatusTag,
  StoleStatusColumn,
  type DataTableFeatures,
  type DataTableView,
  type Density,
  type PageSize,
} from '@tnp/ui';
import type { Stage } from '@tnp/shared';
import { useMemo, useState } from 'react';

type Row = { id: string; name: string; branch: string; cgpa: number; stage: Stage };

const SAMPLE: Row[] = [
  { id: '1', name: 'Sample Student 01', branch: 'CSE', cgpa: 8.42, stage: 'shortlisted' },
  { id: '2', name: 'Sample Student 02', branch: 'ECE', cgpa: 7.9, stage: 'applied' },
  { id: '3', name: 'Sample Student 03', branch: 'ME', cgpa: 9.1, stage: 'placed' },
  { id: '4', name: 'Sample Student 04', branch: 'CSE', cgpa: 6.75, stage: 'not_selected' },
  { id: '5', name: 'Sample Student 05', branch: 'ECE', cgpa: 8.05, stage: 'withdrawn' },
];

const STAGE_LABEL: Record<Stage, string> = {
  draft: 'Draft',
  verified: 'Verified',
  applied: 'Applied',
  shortlisted: 'Shortlisted',
  selected: 'Selected',
  placed: 'Placed',
  not_selected: 'Not selected',
  withdrawn: 'Withdrawn',
};

const helper = createColumnHelper<DataTableFeatures, Row>();
const columns = helper.columns([
  // The first column is the student's stole column and arch avatar.
  helper.accessor('name', {
    header: 'Name',
    meta: { label: 'Name' },
    cell: (c) => (
      <span className="flex items-center gap-3">
        <StoleStatusColumn stage={c.row.original.stage} label={STAGE_LABEL[c.row.original.stage]} />
        <ArchAvatar name={c.getValue()} size={32} />
        <span className="type-label">{c.getValue()}</span>
      </span>
    ),
  }),
  helper.accessor('branch', { header: 'Branch', enableSorting: false, meta: { label: 'Branch' } }),
  helper.accessor('stage', {
    header: 'Status',
    enableSorting: false,
    meta: { label: 'Status' },
    cell: (c) => <StatusTag stage={c.getValue()}>{STAGE_LABEL[c.getValue()]}</StatusTag>,
  }),
  helper.accessor('cgpa', {
    header: 'CGPA',
    meta: { label: 'CGPA', numeric: true },
    cell: (c) => c.getValue().toFixed(2),
  }),
]);

/** Local-state view: the real screens keep this in the URL with useTableState. */
function useLocalView(initialDensity: Density) {
  const [sorting, setSorting] = useState<DataTableView['sorting']>([]);
  const [pageSize, setPageSize] = useState<PageSize>(20);
  const [columnVisibility, setColumnVisibility] = useState<DataTableView['columnVisibility']>({});
  const [density, setDensity] = useState<Density>(initialDensity);
  const view: DataTableView = {
    sorting,
    onSortingChange: setSorting,
    pageSize,
    onPageSizeChange: setPageSize,
    hasPreviousPage: false,
    onPreviousPage: () => {},
    onNextPage: () => {},
    columnVisibility,
    onColumnVisibilityChange: setColumnVisibility,
    density,
    onDensityChange: setDensity,
  };
  return view;
}

export function TableDemo({
  state = 'data',
  density = 'comfortable',
}: {
  state?: 'data' | 'loading' | 'empty' | 'error';
  density?: Density;
}) {
  const view = useLocalView(density);
  const sorted = useMemo(() => {
    const first = view.sorting[0];
    if (!first) return SAMPLE;
    const key = first.id as 'name' | 'cgpa';
    const rows = [...SAMPLE].sort((a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0));
    return first.desc ? rows.reverse() : rows;
  }, [view.sorting]);

  return (
    <DataTable
      caption={`Sample students (${state}, ${density})`}
      columns={columns}
      data={state === 'empty' ? [] : sorted}
      getRowId={(r) => r.id}
      nextCursor={null}
      view={view}
      isLoading={state === 'loading'}
      isError={state === 'error'}
      empty={
        <EmptyState
          headingLevel={3}
          title="No students yet"
          description="Sample copy: students appear here after the allow-list import."
        />
      }
      error={
        <ErrorState
          headingLevel={3}
          title="Could not load students"
          description="Sample copy: the server did not respond."
          action={<Button variant="secondary">Try again</Button>}
        />
      }
      bulkActions={(selected, clear) => (
        <Button variant="ghost" size="sm" onClick={clear}>
          Clear {selected.length}
        </Button>
      )}
    />
  );
}
