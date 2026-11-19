'use client';

import type { DataTableView } from '@tnp/ui';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  parseTableState,
  writeTableState,
  type TableState,
  type TableStateConfig,
} from './table-state';

/**
 * Keeps a DataTable's sort, page, filters, columns and density in the URL so views are
 * shareable and survive reload. Pages using it need a Suspense boundary (useSearchParams).
 */
export function useTableState<S extends string, F extends string = never>(
  config: TableStateConfig<S, F>,
) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const state = parseTableState(new URLSearchParams(searchParams), config);

  const navigate = (next: TableState<S, F>, mode: 'push' | 'replace' = 'push') => {
    const query = writeTableState(new URLSearchParams(searchParams), next, config).toString();
    router[mode](query ? `${pathname}?${query}` : pathname, { scroll: false });
  };
  const firstPage = { cursor: undefined, trail: [] };

  const view: DataTableView = {
    sorting: state.sort ? [{ id: state.sort, desc: state.order === 'desc' }] : [],
    onSortingChange: (sorting) => {
      const first = sorting[0];
      const sort = config.sortable.find((id) => id === first?.id);
      navigate({ ...state, ...firstPage, sort, order: first?.desc ? 'desc' : 'asc' });
    },
    pageSize: state.limit,
    onPageSizeChange: (limit) => navigate({ ...state, ...firstPage, limit }),
    hasPreviousPage: state.cursor !== undefined,
    onPreviousPage: () =>
      navigate({ ...state, cursor: state.trail.at(-1), trail: state.trail.slice(0, -1) }),
    onNextPage: (cursor) =>
      navigate({
        ...state,
        cursor,
        trail: state.cursor ? [...state.trail, state.cursor] : state.trail,
      }),
    columnVisibility: Object.fromEntries(state.hidden.map((id) => [id, false])),
    onColumnVisibilityChange: (visibility) =>
      navigate(
        {
          ...state,
          hidden: Object.entries(visibility)
            .filter(([, visible]) => !visible)
            .map(([id]) => id),
        },
        'replace',
      ),
    density: state.density,
    onDensityChange: (density) => navigate({ ...state, density }, 'replace'),
  };

  return {
    view,
    /** Values for the API request: `?cursor=&limit=&sort=&order=` plus filters. */
    query: {
      cursor: state.cursor,
      limit: state.limit,
      sort: state.sort,
      order: state.order,
      ...state.filters,
    },
    filters: state.filters,
    setFilter: (key: F, value: string | undefined) =>
      navigate({ ...state, ...firstPage, filters: { ...state.filters, [key]: value } }, 'replace'),
  };
}
