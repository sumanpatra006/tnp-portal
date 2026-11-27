'use client';

import type {
  AnalyticsBreakdownDto,
  AnalyticsFilter,
  AnalyticsSummaryDto,
  BreakdownDimension,
} from '@tnp/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

const key = ['analytics'] as const;

const qs = (filter: AnalyticsFilter, extra: Record<string, string> = {}) =>
  new URLSearchParams(
    Object.entries({ ...extra, ...filter }).flatMap(([k, v]) =>
      v === undefined || v === '' ? [] : [[k, String(v)]],
    ),
  ).toString();

/** Figures for the whole cohort the filter names. */
export const useAnalyticsSummary = (filter: AnalyticsFilter) =>
  useQuery({
    queryKey: [...key, 'summary', filter],
    queryFn: () => api<AnalyticsSummaryDto>(`/analytics/summary?${qs(filter)}`),
    // Changing a filter keeps the last figures on screen, so the page never flashes empty.
    placeholderData: keepPreviousData,
  });

export const useAnalyticsBreakdown = (by: BreakdownDimension, filter: AnalyticsFilter) =>
  useQuery({
    queryKey: [...key, 'breakdown', by, filter],
    queryFn: () => api<AnalyticsBreakdownDto>(`/analytics/breakdown?${qs(filter, { by })}`),
    placeholderData: keepPreviousData,
  });
