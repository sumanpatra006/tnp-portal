'use client';

import {
  columnVisibilityFeature,
  createColumnHelper,
  functionalUpdate,
  rowSelectionFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
  type ColumnVisibilityState,
  type RowData,
  type RowSelectionState,
  type SortingState,
} from '@tanstack/react-table';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  Columns3Icon,
} from 'lucide-react';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { cn } from '@tnp/ui/lib/utils';
import { Button } from '@tnp/ui/components/button';
import { Checkbox } from '@tnp/ui/components/checkbox';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@tnp/ui/components/dropdown-menu';
import { Label } from '@tnp/ui/components/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@tnp/ui/components/select';
import { Skeleton } from '@tnp/ui/components/skeleton';

const features = tableFeatures({ rowSortingFeature, rowSelectionFeature, columnVisibilityFeature });

type DataTableFeatures = typeof features;
type DataTableColumn<TData extends RowData> = ColumnDef<DataTableFeatures, TData, unknown>;
type DataTableColumnMeta = {
  /** Right-aligned, tabular figures. */
  numeric?: boolean;
  /** Label used in the column menu and on stacked mobile cards. */
  label?: string;
};

const PAGE_SIZES = [20, 50, 100] as const;
type PageSize = (typeof PAGE_SIZES)[number];
type Density = 'comfortable' | 'compact';

/** Controlled view state; `useTableState` in the app keeps it in the URL. */
type DataTableView = {
  sorting: SortingState;
  onSortingChange: (sorting: SortingState) => void;
  pageSize: PageSize;
  onPageSizeChange: (pageSize: PageSize) => void;
  hasPreviousPage: boolean;
  onPreviousPage: () => void;
  onNextPage: (cursor: string) => void;
  columnVisibility: ColumnVisibilityState;
  onColumnVisibilityChange: (visibility: ColumnVisibilityState) => void;
  density: Density;
  onDensityChange: (density: Density) => void;
};

type DataTableProps<TData extends RowData> = {
  /** Accessible name of the table. */
  caption: string;
  columns: ReadonlyArray<DataTableColumn<TData>>;
  data: TData[];
  getRowId: (row: TData) => string;
  nextCursor: string | null;
  view: DataTableView;
  isLoading?: boolean;
  isError?: boolean;
  empty: ReactNode;
  error: ReactNode;
  /** Filters and other controls shown above the table. */
  toolbar?: ReactNode;
  /** Enables row selection; receives the selected rows on this page. */
  bulkActions?: (selected: TData[], clearSelection: () => void) => ReactNode;
  /** The row open in a side panel: tinted and marked aria-current. */
  activeRowId?: string;
  /**
   * Opens a row when it is clicked outside its controls. A mouse convenience only: the row must
   * also offer a real button or link for keyboard users.
   */
  onRowClick?: (row: TData) => void;
};

const metaOf = (meta: unknown) => (meta ?? {}) as DataTableColumnMeta;

function selectionColumn<TData extends RowData>(): DataTableColumn<TData> {
  return {
    id: 'select',
    enableSorting: false,
    enableHiding: false,
    header: ({ table }) => (
      <Checkbox
        aria-label="Select all rows on this page"
        checked={
          table.getIsAllPageRowsSelected()
            ? true
            : table.getIsSomePageRowsSelected()
              ? 'indeterminate'
              : false
        }
        onCheckedChange={(v) => table.toggleAllPageRowsSelected(v === true)}
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        aria-label="Select row"
        checked={row.getIsSelected()}
        onCheckedChange={(v) => row.toggleSelected(v === true)}
      />
    ),
  };
}

const ariaSort = (dir: false | 'asc' | 'desc') =>
  dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none';

function DataTable<TData extends RowData>({
  caption,
  columns,
  data,
  getRowId,
  nextCursor,
  view,
  isLoading = false,
  isError = false,
  empty,
  error,
  toolbar,
  bulkActions,
  activeRowId,
  onRowClick,
}: DataTableProps<TData>) {
  const selectable = bulkActions !== undefined;
  const allColumns = useMemo(
    () => (selectable ? [selectionColumn<TData>(), ...columns] : columns),
    [columns, selectable],
  );

  // Selection belongs to the rows on screen: new data (another page, sort or filter) clears it.
  const [selection, setSelection] = useState<{ data: TData[]; rows: RowSelectionState }>({
    data,
    rows: {},
  });
  const rowSelection = selection.data === data ? selection.rows : {};

  const table = useTable({
    features,
    columns: allColumns,
    data,
    getRowId: (row) => getRowId(row),
    manualSorting: true,
    enableMultiSort: false,
    enableRowSelection: selectable,
    state: { sorting: view.sorting, columnVisibility: view.columnVisibility, rowSelection },
    onSortingChange: (u) => view.onSortingChange(functionalUpdate(u, view.sorting)),
    onColumnVisibilityChange: (u) =>
      view.onColumnVisibilityChange(functionalUpdate(u, view.columnVisibility)),
    onRowSelectionChange: (u) => setSelection({ data, rows: functionalUpdate(u, rowSelection) }),
  });

  const pageSizeId = useId();
  const selected = table.getSelectedRowModel().rows.map((r) => r.original);
  const clearSelection = () => setSelection({ data, rows: {} });
  const hideable = table.getAllLeafColumns().filter((c) => c.getCanHide());
  const visibleCount = table.getVisibleLeafColumns().length;
  const rowHeight = view.density === 'compact' ? 'h-10' : 'h-12';
  const showEmpty = !isLoading && !isError && data.length === 0;

  return (
    <div data-slot="data-table" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {toolbar}
        <div className="ml-auto flex items-center gap-2">
          {selected.length > 0 && (
            <div className="flex items-center gap-2" aria-live="polite">
              <span className="type-label text-ink">{selected.length} selected</span>
              {bulkActions?.(selected, clearSelection)}
            </div>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" icon={Columns3Icon}>
                View
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Columns</DropdownMenuLabel>
              {hideable.map((column) => (
                <DropdownMenuCheckboxItem
                  key={column.id}
                  checked={column.getIsVisible()}
                  onCheckedChange={(v) => column.toggleVisibility(v)}
                  onSelect={(e) => e.preventDefault()}
                >
                  {metaOf(column.columnDef.meta).label ?? column.id}
                </DropdownMenuCheckboxItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuCheckboxItem
                checked={view.density === 'compact'}
                onCheckedChange={(v) => view.onDensityChange(v ? 'compact' : 'comfortable')}
                onSelect={(e) => e.preventDefault()}
              >
                Compact rows
              </DropdownMenuCheckboxItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {isError ? (
        error
      ) : showEmpty ? (
        empty
      ) : (
        <div className="md:overflow-x-auto md:overflow-y-hidden md:rounded-sheet md:border md:border-line">
          {/* Explicit roles keep table semantics when small screens restyle rows as cards. */}
          <table
            role="table"
            aria-busy={isLoading || undefined}
            className="w-full border-collapse max-md:block"
          >
            <caption className="sr-only">{caption}</caption>
            <thead role="rowgroup" className="bg-muted max-md:hidden">
              {table.getHeaderGroups().map((group) => (
                <tr role="row" key={group.id}>
                  {group.headers.map((header) => {
                    const { numeric } = metaOf(header.column.columnDef.meta);
                    const canSort = header.column.getCanSort();
                    const dir = header.column.getIsSorted();
                    const SortIcon =
                      dir === 'asc'
                        ? ArrowUpIcon
                        : dir === 'desc'
                          ? ArrowDownIcon
                          : ChevronsUpDownIcon;
                    return (
                      <th
                        role="columnheader"
                        key={header.id}
                        scope="col"
                        aria-sort={canSort ? ariaSort(dir) : undefined}
                        className={cn(
                          'h-12 border-b border-line px-3 type-label text-ink',
                          numeric ? 'text-right' : 'text-left',
                        )}
                      >
                        {header.isPlaceholder ? null : canSort ? (
                          <button
                            type="button"
                            onClick={header.column.getToggleSortingHandler()}
                            className={cn(
                              'inline-flex min-h-11 items-center gap-1.5',
                              numeric && 'flex-row-reverse',
                            )}
                          >
                            <table.FlexRender header={header} />
                            <SortIcon
                              aria-hidden
                              className={cn('size-4', dir ? 'text-ink' : 'text-ink-muted')}
                            />
                          </button>
                        ) : (
                          <table.FlexRender header={header} />
                        )}
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody role="rowgroup" className="max-md:flex max-md:flex-col max-md:gap-3">
              {isLoading
                ? Array.from({ length: 5 }, (_, i) => (
                    <tr
                      role="row"
                      key={i}
                      className="border-b border-line last:border-0 max-md:block max-md:rounded-sheet max-md:border max-md:p-4"
                    >
                      <td
                        role="cell"
                        colSpan={visibleCount}
                        className={cn('px-3 max-md:block max-md:h-auto max-md:px-0', rowHeight)}
                      >
                        <Skeleton className="h-4 w-full" />
                      </td>
                    </tr>
                  ))
                : table.getRowModel().rows.map((row) => (
                    <tr
                      role="row"
                      key={row.id}
                      data-row-id={row.id}
                      data-state={row.getIsSelected() ? 'selected' : undefined}
                      aria-current={activeRowId === row.id || undefined}
                      onClick={
                        onRowClick &&
                        ((event) => {
                          const target = event.target as HTMLElement;
                          if (!target.closest('button, a, input, [role="checkbox"]')) {
                            onRowClick(row.original);
                          }
                        })
                      }
                      className={cn(
                        'border-b border-line last:border-0 not-data-[state=selected]:hover:bg-accent data-[state=selected]:bg-selected aria-[current=true]:bg-selected',
                        'max-md:grid max-md:gap-2 max-md:rounded-sheet max-md:border max-md:p-4 max-md:last:border',
                        onRowClick && 'cursor-pointer',
                      )}
                    >
                      {row.getVisibleCells().map((cell, index) => {
                        const meta = metaOf(cell.column.columnDef.meta);
                        // On cards, the first data column leads without a label.
                        const lead = index === (selectable ? 1 : 0) || cell.column.id === 'select';
                        return (
                          <td
                            role="cell"
                            key={cell.id}
                            data-label={meta.label ?? cell.column.id}
                            className={cn(
                              'px-3 type-body-dense text-ink',
                              rowHeight,
                              meta.numeric && 'text-right type-figure',
                              'max-md:flex max-md:h-auto max-md:items-center max-md:justify-between max-md:gap-4 max-md:px-0',
                              lead
                                ? 'max-md:type-label'
                                : 'max-md:before:type-label max-md:before:text-ink-muted max-md:before:content-[attr(data-label)]',
                            )}
                          >
                            <table.FlexRender cell={cell} />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3">
        <div className="flex items-center gap-2">
          <Label htmlFor={pageSizeId}>Rows per page</Label>
          <Select
            id={pageSizeId}
            value={String(view.pageSize)}
            onValueChange={(v) => view.onPageSizeChange(Number(v) as PageSize)}
          >
            <SelectTrigger className="w-24">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <nav aria-label="Pagination" className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            icon={ChevronLeftIcon}
            disabled={!view.hasPreviousPage || isLoading}
            onClick={view.onPreviousPage}
          >
            Previous
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={nextCursor === null || isLoading}
            onClick={() => nextCursor !== null && view.onNextPage(nextCursor)}
          >
            Next
            <ChevronRightIcon aria-hidden />
          </Button>
        </nav>
      </div>
    </div>
  );
}

export {
  createColumnHelper,
  DataTable,
  PAGE_SIZES,
  type DataTableColumn,
  type DataTableColumnMeta,
  type DataTableFeatures,
  type DataTableProps,
  type DataTableView,
  type Density,
  type PageSize,
};
