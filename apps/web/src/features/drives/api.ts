'use client';

import type {
  CalendarItem,
  CreateDriveInput,
  DriveDto,
  DriveListItem,
  EligibleCount,
  Paginated,
  StudentDriveDto,
  StudentDriveListItem,
  UpdateDriveInput,
} from '@tnp/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, send } from '@/lib/api';

export type DriveListQuery = { status?: string; cursor?: string; limit: number };

const listKey = ['drives', 'list'] as const;
const driveKey = (id: string) => ['drives', id] as const;
const countKey = (id: string) => ['drives', id, 'eligible-count'] as const;

const qs = (query: Record<string, string | number | undefined>) =>
  new URLSearchParams(
    Object.entries(query).flatMap(([k, v]) =>
      v === undefined || v === '' ? [] : [[k, String(v)]],
    ),
  ).toString();

export const useDrives = (query: DriveListQuery) =>
  useQuery({
    queryKey: [...listKey, query],
    queryFn: () => api<Paginated<DriveListItem>>(`/drives?${qs(query)}`),
    placeholderData: keepPreviousData,
  });

export const useDrive = (id: string | undefined) =>
  useQuery({
    queryKey: driveKey(id ?? ''),
    queryFn: async () => (await api<{ drive: DriveDto }>(`/drives/${id}`)).drive,
    enabled: Boolean(id),
  });

export const useEligibleCount = (id: string | undefined) =>
  useQuery({
    queryKey: countKey(id ?? ''),
    queryFn: () => api<EligibleCount>(`/drives/${id}/eligible-count`),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
  });

export const useCalendar = (from: string, to: string) =>
  useQuery({
    queryKey: ['drives', 'calendar', from, to],
    queryFn: async () =>
      (await api<{ data: CalendarItem[] }>(`/drives/calendar?${qs({ from, to })}`)).data,
    placeholderData: keepPreviousData,
  });

/** Refreshes the list, and the drive with its eligible count. */
function useRefresh() {
  const client = useQueryClient();
  return (drive: DriveDto) => {
    client.setQueryData(driveKey(drive.id), drive);
    return Promise.all([
      client.invalidateQueries({ queryKey: listKey }),
      client.invalidateQueries({ queryKey: ['drives', 'calendar'] }),
      client.invalidateQueries({ queryKey: countKey(drive.id) }),
    ]);
  };
}

export const useSaveDrive = () => {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ id, body }: { id?: string; body: CreateDriveInput | UpdateDriveInput }) =>
      (
        await send<{ drive: DriveDto }>(
          id ? `/drives/${id}` : '/drives',
          id ? 'PATCH' : 'POST',
          body,
        )
      ).drive,
    onSuccess: refresh,
  });
};

export const DRIVE_ACTIONS = {
  PUBLISH: 'publish',
  OPEN: 'open',
  CLOSE: 'close',
  START: 'start',
  DECLARE_RESULTS: 'declare-results',
  CLOSE_DRIVE: 'close-drive',
  CANCEL: 'cancel',
} as const;
export type DriveAction = keyof typeof DRIVE_ACTIONS;

export const useDriveAction = () => {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ id, action }: { id: string; action: DriveAction }) =>
      (await send<{ drive: DriveDto }>(`/drives/${id}/${DRIVE_ACTIONS[action]}`, 'POST')).drive,
    onSuccess: refresh,
  });
};

export const useDeleteDraft = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => send(`/drives/${id}`, 'DELETE'),
    onSuccess: (_data, id) => {
      client.removeQueries({ queryKey: driveKey(id) });
      return client.invalidateQueries({ queryKey: listKey });
    },
  });
};

// ───────── Student view ─────────

export type MyDrivesQuery = { type?: string; eligible?: string; cursor?: string; limit: number };

export const useMyDrives = (query: MyDrivesQuery) =>
  useQuery({
    queryKey: ['me', 'drives', query],
    queryFn: () => api<Paginated<StudentDriveListItem>>(`/me/drives?${qs(query)}`),
    placeholderData: keepPreviousData,
  });

export const useMyDrive = (id: string) =>
  useQuery({
    queryKey: ['me', 'drives', id],
    queryFn: async () => (await api<{ drive: StudentDriveDto }>(`/me/drives/${id}`)).drive,
  });
