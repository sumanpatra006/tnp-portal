'use client';

import type {
  AuthUser,
  OverridePlanInput,
  Paginated,
  PlatformInstitution,
  PlatformInstitutionDetail,
} from '@tnp/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, send } from '@/lib/api';

const listKey = ['platform', 'institutions'] as const;
const detailKey = (id: string) => ['platform', 'institution', id] as const;

export const useInstitutions = () =>
  useInfiniteQuery({
    queryKey: listKey,
    initialPageParam: '',
    queryFn: ({ pageParam }) =>
      api<Paginated<PlatformInstitution>>(
        `/platform/institutions?limit=50${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`,
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

export const useInstitutionDetail = (id: string) =>
  useQuery({
    queryKey: detailKey(id),
    queryFn: () => api<PlatformInstitutionDetail>(`/platform/institutions/${id}`),
  });

/** Suspend, reactivate and plan override all answer with the updated institution. */
const useInstitutionChange = <T>(id: string, request: (input: T) => Promise<unknown>) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: detailKey(id) });
      void client.invalidateQueries({ queryKey: listKey });
    },
  });
};

export const useSetActive = (id: string) =>
  useInstitutionChange(id, (active: boolean) =>
    send(`/platform/institutions/${id}/${active ? 'reactivate' : 'suspend'}`, 'POST'),
  );

export const useOverridePlan = (id: string) =>
  useInstitutionChange(id, (input: OverridePlanInput) =>
    send(`/platform/institutions/${id}/plan`, 'PATCH', input),
  );

export const useImpersonate = () =>
  useMutation({
    mutationFn: async (userId: string) =>
      (await send<{ user: AuthUser }>(`/platform/impersonate/${userId}`, 'POST')).user,
  });
