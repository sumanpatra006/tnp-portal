'use client';

import type { DriveApplicantsDto, DriveDto, OfferDto } from '@tnp/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';

export type ApplicantsQuery = { roundId?: string; cursor?: string; limit: number };

const applicantsKey = (driveId: string) => ['drives', driveId, 'applicants'] as const;
const offersKey = (driveId: string) => ['drives', driveId, 'offers'] as const;

const qs = (query: Record<string, string | number | undefined>) =>
  new URLSearchParams(
    Object.entries(query).flatMap(([k, v]) =>
      v === undefined || v === '' ? [] : [[k, String(v)]],
    ),
  ).toString();

/** The drive (same cache entry as the drive pages use). */
export const useDrive = (id: string) =>
  useQuery({
    queryKey: ['drives', id] as const,
    queryFn: async () => (await api<{ drive: DriveDto }>(`/drives/${id}`)).drive,
  });

export const useApplicants = (driveId: string, query: ApplicantsQuery) =>
  useQuery({
    queryKey: [...applicantsKey(driveId), query],
    queryFn: () => api<DriveApplicantsDto>(`/drives/${driveId}/applications?${qs(query)}`),
    placeholderData: keepPreviousData,
  });

/**
 * The drive's offers, or null for staff who may not see offers (no offer:manage), so the board
 * hides the offer controls instead of guessing from the role.
 */
export const useDriveOffers = (driveId: string) =>
  useQuery({
    queryKey: offersKey(driveId),
    queryFn: async () => {
      try {
        return (await api<{ data: OfferDto[] }>(`/drives/${driveId}/offers`)).data;
      } catch (error) {
        if (error instanceof ApiError && error.status === 403) return null;
        throw error;
      }
    },
  });
