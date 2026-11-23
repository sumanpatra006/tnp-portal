'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AnnouncementDto,
  CreateAnnouncementInput,
  MyAnnouncementDto,
  UpdateAnnouncementInput,
} from '@tnp/shared';
import { api, send } from '@/lib/api';

const listKey = ['announcements'] as const;
const mineKey = ['me', 'announcements'] as const;

/** T&P's view: every announcement, expired ones included (a college posts few). */
export const useAnnouncements = () =>
  useQuery({
    queryKey: listKey,
    queryFn: async () => (await api<{ data: AnnouncementDto[] }>('/announcements?limit=100')).data,
  });

/** What the signed-in student sees. */
export const useMyAnnouncements = () =>
  useQuery({
    queryKey: mineKey,
    queryFn: async () => (await api<{ data: MyAnnouncementDto[] }>('/me/announcements')).data,
  });

function useChanged<V, R>(mutationFn: (vars: V) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: listKey }),
        client.invalidateQueries({ queryKey: mineKey }),
      ]),
  });
}

export const useCreateAnnouncement = () =>
  useChanged((body: CreateAnnouncementInput) =>
    send<{ announcement: AnnouncementDto; recipients: number }>('/announcements', 'POST', body),
  );

export const useUpdateAnnouncement = () =>
  useChanged(({ id, body }: { id: string; body: UpdateAnnouncementInput }) =>
    send<{ announcement: AnnouncementDto }>(`/announcements/${id}`, 'PATCH', body),
  );

export const useDeleteAnnouncement = () =>
  useChanged((id: string) => send(`/announcements/${id}`, 'DELETE'));
