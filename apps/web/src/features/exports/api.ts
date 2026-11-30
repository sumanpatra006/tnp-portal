'use client';

import type { CreateExportInput, ExportJobDto, Paginated } from '@tnp/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, send } from '@/lib/api';

const listKey = ['exports'] as const;

/** While an export is still being built, the history page asks again. */
const POLL_MS = 3000;
const pending = (jobs: ExportJobDto[] | undefined) =>
  jobs?.some((job) => job.status === 'QUEUED' || job.status === 'BUILDING') ?? false;

export const useExports = (limit = 20) =>
  useQuery({
    queryKey: [...listKey, limit],
    queryFn: () => api<Paginated<ExportJobDto>>(`/exports?limit=${limit}`),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (pending(query.state.data?.data) ? POLL_MS : false),
  });

export const useCreateExport = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateExportInput) =>
      (await send<{ export: ExportJobDto }>('/exports', 'POST', body)).export,
    onSuccess: () => client.invalidateQueries({ queryKey: listKey }),
  });
};

/** The signed link is fetched when asked for: it is only good for ten minutes. */
export const exportDownloadUrl = async (id: string) =>
  (await api<{ url: string }>(`/exports/${id}/download`)).url;
