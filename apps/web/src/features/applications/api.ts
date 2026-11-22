'use client';

import type { MyApplicationDto, MyOfferDto, Paginated } from '@tnp/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, send } from '@/lib/api';

const applicationsKey = ['me', 'applications'] as const;
const offersKey = ['me', 'offers'] as const;

/** Everything the student has applied for (a student has far fewer than 100). */
export const useMyApplications = () =>
  useQuery({
    queryKey: applicationsKey,
    queryFn: async () =>
      (await api<Paginated<MyApplicationDto>>('/me/applications?limit=100')).data,
  });

/** Refreshes what an application or offer change affects. */
function useRefresh() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: applicationsKey }),
      client.invalidateQueries({ queryKey: offersKey }),
      client.invalidateQueries({ queryKey: ['me', 'drives'] }),
    ]);
}

/** Applies once per key: a double tap or a retry with the same key cannot apply twice. */
export const useApply = () => {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ jobProfileId, key }: { jobProfileId: string; key: string }) =>
      (
        await api<{ application: MyApplicationDto }>('/me/applications', {
          method: 'POST',
          headers: { 'Idempotency-Key': key },
          body: JSON.stringify({ jobProfileId }),
        })
      ).application,
    onSuccess: refresh,
  });
};

export const useWithdraw = () => {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (id: string) => send(`/me/applications/${id}/withdraw`, 'POST'),
    onSuccess: refresh,
  });
};

export const useMyOffers = () =>
  useQuery({
    queryKey: offersKey,
    queryFn: async () => (await api<{ data: MyOfferDto[] }>('/me/offers')).data,
  });

export const useMyOffer = (id: string) =>
  useQuery({
    queryKey: [...offersKey, id],
    queryFn: async () => (await api<{ offer: MyOfferDto }>(`/me/offers/${id}`)).offer,
    // The letter link lasts 10 minutes.
    staleTime: 5 * 60_000,
  });

export const useAnswerOffer = () => {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ id, answer }: { id: string; answer: 'accept' | 'decline' }) =>
      (await send<{ offer: MyOfferDto }>(`/me/offers/${id}/${answer}`, 'POST')).offer,
    onSuccess: refresh,
  });
};
