'use client';

import type {
  DriveApplicantsDto,
  ExportJobDto,
  OfferSubmissionDto,
  RecruiterDriveDto,
  RoundOutcome,
  RoundResultsResponse,
  SubmitOfferInput,
} from '@tnp/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, send } from '@/lib/api';

const key = ['recruiter'] as const;
const driveKey = (id: string) => [...key, 'drives', id] as const;

const qs = (query: Record<string, string | number | undefined>) =>
  new URLSearchParams(
    Object.entries(query).flatMap(([k, v]) =>
      v === undefined || v === '' ? [] : [[k, String(v)]],
    ),
  ).toString();

/** The drives T&P gave this company user. */
export const useMyDrives = () =>
  useQuery({
    queryKey: [...key, 'drives'],
    queryFn: async () => (await api<{ data: RecruiterDriveDto[] }>('/recruiter/drives')).data,
  });

export const useMyDrive = (id: string) =>
  useQuery({
    queryKey: driveKey(id),
    queryFn: async () => (await api<{ drive: RecruiterDriveDto }>(`/recruiter/drives/${id}`)).drive,
  });

export type ApplicantsQuery = { roundId?: string; cursor?: string; limit: number };

export const useRecruiterApplicants = (driveId: string, query: ApplicantsQuery) =>
  useQuery({
    queryKey: [...driveKey(driveId), 'applicants', query],
    queryFn: () =>
      api<DriveApplicantsDto>(`/recruiter/drives/${driveId}/applications?${qs(query)}`),
    placeholderData: keepPreviousData,
  });

/** What this company sent for the drive, and what T&P did with it. */
export const useMySubmissions = (driveId: string) =>
  useQuery({
    queryKey: [...driveKey(driveId), 'submissions'],
    queryFn: async () =>
      (await api<{ data: OfferSubmissionDto[] }>(`/recruiter/offer-submissions?${qs({ driveId })}`))
        .data,
  });

/** After any change: the applicants, their counts, the submissions and the drive itself. */
function useRefresh(driveId: string) {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: driveKey(driveId) });
}

export const useRecordResults = (driveId: string) => {
  const refresh = useRefresh(driveId);
  return useMutation({
    mutationFn: (vars: { roundId: string; applicationIds: string[]; outcome: RoundOutcome }) =>
      send<RoundResultsResponse>(`/recruiter/rounds/${vars.roundId}/results`, 'POST', {
        applicationIds: vars.applicationIds,
        outcome: vars.outcome,
      }),
    onSuccess: refresh,
  });
};

export const useSubmitOffer = (driveId: string) => {
  const refresh = useRefresh(driveId);
  return useMutation({
    mutationFn: async (vars: { applicationId: string; body: SubmitOfferInput }) =>
      (
        await send<{ submission: OfferSubmissionDto }>(
          `/recruiter/applications/${vars.applicationId}/offer`,
          'POST',
          vars.body,
        )
      ).submission,
    onSuccess: refresh,
  });
};

/** A 10-minute link to the résumé the applicant froze when they applied. */
export const resumeUrl = async (applicationId: string) =>
  (await api<{ url: string }>(`/recruiter/applications/${applicationId}/resume`)).url;

const READY = new Set(['READY', 'FAILED']);

export const useRequestResumeZip = (driveId: string) =>
  useMutation({
    mutationFn: async () =>
      (await send<{ export: ExportJobDto }>(`/recruiter/drives/${driveId}/resume-zip`, 'POST'))
        .export,
  });

/** The ZIP request, asked again every second while the worker builds it. */
export const useMyExport = (id: string | null) =>
  useQuery({
    queryKey: [...key, 'exports', id ?? ''],
    queryFn: async () => (await api<{ export: ExportJobDto }>(`/recruiter/exports/${id}`)).export,
    enabled: Boolean(id),
    refetchInterval: (query) => (READY.has(query.state.data?.status ?? '') ? false : 1000),
  });

export const exportDownloadUrl = async (id: string) =>
  (await api<{ url: string }>(`/recruiter/exports/${id}/download`)).url;
