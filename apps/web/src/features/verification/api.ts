'use client';

import type {
  ChangeRequestDto,
  Paginated,
  StudentProfileDto,
  VerificationQueueItem,
} from '@tnp/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, send } from '@/lib/api';

export type QueueQuery = {
  status?: string;
  departmentId?: string;
  graduationYear?: string;
  cursor?: string;
  limit: number;
};
export type ChangeRequestRow = ChangeRequestDto & {
  student: { id: string; regNo: string; name: string; departmentCode: string };
};

const queueKey = ['verification', 'queue'] as const;
const changesKey = ['verification', 'change-requests'] as const;
const studentKey = (id: string) => ['students', id] as const;

const qs = (query: Record<string, string | number | undefined>) =>
  new URLSearchParams(
    Object.entries(query).flatMap(([k, v]) =>
      v === undefined || v === '' ? [] : [[k, String(v)]],
    ),
  ).toString();

export const useQueue = (query: QueueQuery) =>
  useQuery({
    queryKey: [...queueKey, query],
    queryFn: () => api<Paginated<VerificationQueueItem>>(`/verification/queue?${qs(query)}`),
    placeholderData: keepPreviousData,
  });

export const useStudent = (id: string | undefined) =>
  useQuery({
    queryKey: studentKey(id ?? ''),
    queryFn: async () => (await api<{ profile: StudentProfileDto }>(`/students/${id}`)).profile,
    enabled: Boolean(id),
  });

export const useChangeRequests = (query: { status?: string; cursor?: string; limit: number }) =>
  useQuery({
    queryKey: [...changesKey, query],
    queryFn: () => api<Paginated<ChangeRequestRow>>(`/verification/change-requests?${qs(query)}`),
    placeholderData: keepPreviousData,
  });

/** A staff action on one student: the queue and that student's profile are refreshed after. */
function useStudentAction<V>(run: (vars: V) => Promise<unknown>, studentOf: (vars: V) => string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (_data, vars) =>
      Promise.all([
        client.invalidateQueries({ queryKey: queueKey }),
        client.invalidateQueries({ queryKey: studentKey(studentOf(vars)) }),
      ]),
  });
}

export const useVerifyStudent = () =>
  useStudentAction(
    (id: string) => send(`/students/${id}/verify`, 'POST'),
    (id) => id,
  );

export const useRequestChanges = () =>
  useStudentAction(
    ({ id, comment }: { id: string; comment: string }) =>
      send(`/students/${id}/request-changes`, 'POST', { comment }),
    (v) => v.id,
  );

export const useReviewDocument = () =>
  useStudentAction(
    ({ studentId, docId, reason }: { studentId: string; docId: string; reason?: string }) =>
      send(
        `/students/${studentId}/documents/${docId}/${reason ? 'reject' : 'verify'}`,
        'POST',
        reason ? { reason } : undefined,
      ),
    (v) => v.studentId,
  );

export const useBulkVerify = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (studentIds: string[]) =>
      send<{ verified: string[]; skipped: { id: string; reason: string }[] }>(
        '/students/verify/bulk',
        'POST',
        { studentIds },
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ['verification'] }),
  });
};

export const useReviewChangeRequest = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, approve, note }: { id: string; approve: boolean; note?: string }) =>
      send(
        `/change-requests/${id}/${approve ? 'approve' : 'reject'}`,
        'POST',
        note ? { note } : {},
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ['verification'] }),
  });
};
