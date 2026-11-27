'use client';

import type { AnalyticsFilter } from '@tnp/shared';
// The zod-free entry point: this route must not pull the schema barrel into its bundle.
import { CTC_BANDS } from '@tnp/shared/ctc';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { DRIVE_TYPE_LABELS } from './drive-types';

/** The filters that live in the URL, so a view can be shared or reloaded as it was. */
export const FILTER_KEYS = ['graduationYear', 'departmentId', 'driveType', 'ctcBand'] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];

const isDriveType = (value: string): value is keyof typeof DRIVE_TYPE_LABELS =>
  value in DRIVE_TYPE_LABELS;

/**
 * The chosen filters as the API takes them. A CTC band is one control in the UI but a range on
 * the wire, and the band's upper edge is exclusive while `maxCtcPaise` is inclusive. Anything
 * unrecognised in the URL is dropped rather than sent on to be rejected.
 */
export function toFilter(raw: Partial<Record<FilterKey, string>>): AnalyticsFilter {
  const year = Number(raw.graduationYear);
  const band = CTC_BANDS.find((b) => b.key === raw.ctcBand);
  return {
    ...(Number.isInteger(year) && year > 0 ? { graduationYear: year } : {}),
    ...(raw.departmentId ? { departmentId: raw.departmentId } : {}),
    ...(raw.driveType && isDriveType(raw.driveType) ? { driveType: raw.driveType } : {}),
    ...(band
      ? {
          minCtcPaise: band.fromPaise,
          ...(band.toPaise === null ? {} : { maxCtcPaise: band.toPaise - 1 }),
        }
      : {}),
  };
}

/** Reads the filter bar out of the URL and writes changes back to it. */
export function useFilters() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const raw = Object.fromEntries(
    FILTER_KEYS.flatMap((key) => {
      const value = searchParams.get(key);
      return value ? [[key, value] as const] : [];
    }),
  ) as Partial<Record<FilterKey, string>>;

  const setFilter = (key: FilterKey, value: string | undefined) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const clear = () => {
    const next = new URLSearchParams(searchParams);
    for (const key of FILTER_KEYS) next.delete(key);
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  return {
    chosen: raw,
    filter: toFilter(raw),
    setFilter,
    clear,
    any: FILTER_KEYS.some((key) => raw[key]),
  };
}
