import { describe, expect, it } from 'vitest';
import { parseTableState, writeTableState, type TableState } from './table-state';

const config = {
  sortable: ['name', 'cgpa'] as const,
  filters: ['status', 'branch'] as const,
  hideable: ['email', 'phone'],
};
type S = (typeof config.sortable)[number];
type F = (typeof config.filters)[number];

const parse = (query: string) => parseTableState(new URLSearchParams(query), config);

describe('parseTableState', () => {
  it('defaults to the first page, 20 rows, comfortable, unsorted', () => {
    expect(parse('')).toEqual({
      sort: undefined,
      order: 'asc',
      limit: 20,
      cursor: undefined,
      trail: [],
      hidden: [],
      density: 'comfortable',
      filters: {},
    });
  });

  it('reads every known param', () => {
    expect(
      parse(
        'sort=cgpa&order=desc&limit=50&cursor=c3&trail=c1,c2&hide=email&density=compact&status=OPEN',
      ),
    ).toEqual({
      sort: 'cgpa',
      order: 'desc',
      limit: 50,
      cursor: 'c3',
      trail: ['c1', 'c2'],
      hidden: ['email'],
      density: 'compact',
      filters: { status: 'OPEN' },
    });
  });

  it.each([
    ['sort=passwordHash', 'sort', undefined],
    ['order=sideways', 'order', 'asc'],
    ['limit=1000', 'limit', 20],
    ['limit=abc', 'limit', 20],
    ['density=huge', 'density', 'comfortable'],
    [`cursor=${'x'.repeat(300)}`, 'cursor', undefined],
  ] as const)('ignores a value outside the whitelist: %s', (query, key, expected) => {
    expect(parse(query)[key]).toEqual(expected);
  });

  it('ignores unknown filters and columns that cannot be hidden', () => {
    const state = parse('institutionId=other&hide=name,phone');
    expect(state.filters).toEqual({});
    expect(state.hidden).toEqual(['phone']);
  });

  it('drops a trail that has no current cursor', () => {
    expect(parse('trail=c1').trail).toEqual([]);
  });
});

describe('writeTableState', () => {
  const base: TableState<S, F> = parse('');

  it('writes nothing for the default state', () => {
    expect(writeTableState(new URLSearchParams(), base, config).toString()).toBe('');
  });

  it('round-trips through the URL', () => {
    const query =
      'sort=cgpa&order=desc&limit=100&cursor=c2&trail=c1&hide=email&density=compact&branch=CSE';
    const written = writeTableState(new URLSearchParams(), parse(query), config);
    expect(parse(written.toString())).toEqual(parse(query));
  });

  it('keeps params that belong to the rest of the page and clears stale table ones', () => {
    const current = new URLSearchParams('tab=drives&sort=name&status=OPEN');
    const written = writeTableState(current, { ...base, filters: {} }, config);
    expect(written.toString()).toBe('tab=drives');
  });
});
