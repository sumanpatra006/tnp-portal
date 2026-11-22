'use client';

import type {
  ImportJobDto,
  IssueOfferInput,
  OfferDto,
  RoundOutcome,
  RoundResultsResponse,
} from '@tnp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, send } from '@/lib/api';

// Changes from the board's panels, loaded with them rather than with the board.

/** After any change: the applicants, their counts, the offers and the drive itself. */
function useRefresh(driveId: string) {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['drives', driveId, 'applicants'] }),
      client.invalidateQueries({ queryKey: ['drives', driveId, 'offers'] }),
      client.invalidateQueries({ queryKey: ['drives', driveId] }),
    ]);
}

export const useRecordResults = (driveId: string) => {
  const refresh = useRefresh(driveId);
  return useMutation({
    mutationFn: (vars: { roundId: string; applicationIds: string[]; outcome: RoundOutcome }) =>
      send<RoundResultsResponse>(`/rounds/${vars.roundId}/results`, 'POST', {
        applicationIds: vars.applicationIds,
        outcome: vars.outcome,
      }),
    onSuccess: refresh,
  });
};

export const useStartRounds = (driveId: string) => {
  const refresh = useRefresh(driveId);
  return useMutation({
    mutationFn: () => send(`/drives/${driveId}/start-rounds`, 'POST'),
    onSuccess: refresh,
  });
};

export const useIssueOffer = (driveId: string) => {
  const refresh = useRefresh(driveId);
  return useMutation({
    mutationFn: async ({ applicationId, body }: { applicationId: string; body: IssueOfferInput }) =>
      (await send<{ offer: OfferDto }>(`/applications/${applicationId}/offer`, 'POST', body)).offer,
    onSuccess: refresh,
  });
};

// ───────── Results CSV ─────────

type ImportBody = { import: ImportJobDto };
const BUSY = new Set(['UPLOADED', 'VALIDATING', 'IMPORTING']);
const importKey = (roundId: string, id: string) => ['rounds', roundId, 'imports', id] as const;
const importPath = (roundId: string, id = '') =>
  `/rounds/${roundId}/results/import${id ? `/${id}` : ''}`;

export const useUploadResults = (roundId: string) =>
  useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData();
      body.append('file', file);
      return (await api<ImportBody>(importPath(roundId), { method: 'POST', body })).import;
    },
  });

/** The import, asked again every second while the worker checks or records it. */
export const useResultsImport = (roundId: string, id: string | null, onDone: () => void) =>
  useQuery({
    queryKey: importKey(roundId, id ?? ''),
    queryFn: async () => {
      const job = (await api<ImportBody>(importPath(roundId, id ?? ''))).import;
      if (job.status === 'DONE') onDone();
      return job;
    },
    enabled: Boolean(id),
    refetchInterval: (query) => (BUSY.has(query.state.data?.status ?? '') ? 1000 : false),
  });

export const useConfirmResults = (roundId: string, id: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await send<ImportBody>(`${importPath(roundId, id)}/confirm`, 'POST')).import,
    onSuccess: (job) => client.setQueryData(importKey(roundId, id), job),
  });
};

export const resultsErrorReport = async (roundId: string, id: string) =>
  (await api<{ url: string }>(`${importPath(roundId, id)}/error-report`)).url;

export const useRefreshApplicants = useRefresh;
