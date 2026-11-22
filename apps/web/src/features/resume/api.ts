'use client';

import type { ResumeDto } from '@tnp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

const key = ['me', 'resume'] as const;

/** The resume; asks again every 1.5 s while the worker renders it. */
export const useResume = () =>
  useQuery({
    queryKey: key,
    queryFn: () => api<ResumeDto>('/me/resume'),
    refetchInterval: (query) => (query.state.data?.status === 'RENDERING' ? 1500 : false),
    // Signed links last 10 minutes; fetch a fresh one well before.
    staleTime: 5 * 60_000,
  });

/** A fresh link that downloads the PDF. */
export const downloadUrl = async () => (await api<ResumeDto>('/me/resume?download=true')).url;

/** Renders again after a failure. */
export const useRetryResume = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api<ResumeDto>('/me/resume?retry=true'),
    onSuccess: (data) => client.setQueryData(key, data),
  });
};
