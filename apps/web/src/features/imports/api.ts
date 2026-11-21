'use client';

import type { ImportJobDto } from '@tnp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, send } from '@/lib/api';
import { env } from '@/lib/env';

type ImportBody = { import: ImportJobDto };
const importKey = (id: string) => ['imports', id] as const;

/** The worker is still on it: ask again shortly. */
const BUSY = new Set(['UPLOADED', 'VALIDATING', 'IMPORTING']);

export const TEMPLATE_URL = `${env.NEXT_PUBLIC_API_URL}/imports/templates/students.csv`;

export const useUploadImport = () =>
  useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData();
      body.append('file', file);
      return (await api<ImportBody>('/imports', { method: 'POST', body })).import;
    },
  });

export const useImport = (id: string | null) =>
  useQuery({
    queryKey: importKey(id ?? ''),
    queryFn: async () => (await api<ImportBody>(`/imports/${id}`)).import,
    enabled: Boolean(id),
    refetchInterval: (query) => (BUSY.has(query.state.data?.status ?? '') ? 1000 : false),
  });

export const useConfirmImport = (id: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => (await send<ImportBody>(`/imports/${id}/confirm`, 'POST')).import,
    onSuccess: (job) => client.setQueryData(importKey(id), job),
  });
};

export const useErrorReport = (id: string) =>
  useMutation({
    mutationFn: async () => (await api<{ url: string }>(`/imports/${id}/error-report`)).url,
  });
