import { PAGE_SIZES, type Density, type PageSize } from '@tnp/ui/components/data-table';

export type TableStateConfig<S extends string, F extends string> = {
  /** Column ids the API can sort by; anything else in the URL is ignored. */
  sortable: readonly S[];
  /** Filter param names the screen understands. */
  filters?: readonly F[];
  /** Column ids the user may hide. */
  hideable?: readonly string[];
};

export type TableState<S extends string, F extends string> = {
  sort?: S;
  order: 'asc' | 'desc';
  limit: PageSize;
  cursor?: string;
  /** Cursors of the pages before the current one, so Previous survives a reload. */
  trail: string[];
  hidden: string[];
  density: Density;
  filters: Partial<Record<F, string>>;
};

const TABLE_KEYS = ['sort', 'order', 'limit', 'cursor', 'trail', 'hide', 'density'] as const;
const MAX_CURSOR = 256;

const isOneOf = <T extends string>(list: readonly T[], value: string | null): value is T =>
  value !== null && (list as readonly string[]).includes(value);

const list = (value: string | null) => (value ? value.split(',').filter(Boolean) : []);

const validCursor = (value: string | null | undefined) =>
  value && value.length <= MAX_CURSOR ? value : undefined;

export function parseTableState<S extends string, F extends string>(
  params: URLSearchParams,
  config: TableStateConfig<S, F>,
): TableState<S, F> {
  const sort = params.get('sort');
  const limit = Number(params.get('limit'));
  const cursor = validCursor(params.get('cursor'));
  const filters: Partial<Record<F, string>> = {};
  for (const key of config.filters ?? []) {
    const value = params.get(key);
    if (value) filters[key] = value;
  }
  return {
    sort: isOneOf(config.sortable, sort) ? sort : undefined,
    order: params.get('order') === 'desc' ? 'desc' : 'asc',
    limit: (PAGE_SIZES as readonly number[]).includes(limit) ? (limit as PageSize) : PAGE_SIZES[0],
    cursor,
    trail: cursor ? list(params.get('trail')).filter((c) => validCursor(c)) : [],
    hidden: list(params.get('hide')).filter((id) => (config.hideable ?? []).includes(id)),
    density: params.get('density') === 'compact' ? 'compact' : 'comfortable',
    filters,
  };
}

/** Writes table state over `current`, keeping any params that belong to the rest of the page. */
export function writeTableState<S extends string, F extends string>(
  current: URLSearchParams,
  state: TableState<S, F>,
  config: TableStateConfig<S, F>,
): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const key of [...TABLE_KEYS, ...(config.filters ?? [])]) next.delete(key);

  if (state.sort) {
    next.set('sort', state.sort);
    if (state.order === 'desc') next.set('order', 'desc');
  }
  if (state.limit !== PAGE_SIZES[0]) next.set('limit', String(state.limit));
  if (state.cursor) {
    next.set('cursor', state.cursor);
    if (state.trail.length > 0) next.set('trail', state.trail.join(','));
  }
  if (state.hidden.length > 0) next.set('hide', state.hidden.join(','));
  if (state.density === 'compact') next.set('density', 'compact');
  for (const key of config.filters ?? []) {
    const value = state.filters[key];
    if (value) next.set(key, value);
  }
  return next;
}
