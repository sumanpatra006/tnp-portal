'use client';

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationListDto, NotificationType } from '@tnp/shared';
import { useEffect, useState } from 'react';
import { api, send } from '@/lib/api';
import { env } from '@/lib/env';
import { startNotificationStream } from './stream';

export const notificationsKey = ['me', 'notifications'] as const;

export type NotificationFilter = { unread?: boolean; type?: NotificationType };

function listPath(filter: NotificationFilter, limit: number, cursor?: string | null) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (filter.unread) params.set('unread', 'true');
  if (filter.type) params.set('type', filter.type);
  if (cursor) params.set('cursor', cursor);
  return `/me/notifications?${params}`;
}

/** The newest few, for the bell. Without a live stream it polls once a minute instead. */
export const useRecentNotifications = (streaming: boolean) =>
  useQuery({
    queryKey: [...notificationsKey, 'recent'],
    queryFn: () => api<NotificationListDto>(listPath({}, 8)),
    refetchInterval: streaming ? false : 60_000,
  });

/** The notifications page: filtered, a page at a time. */
export const useNotificationPages = (filter: NotificationFilter) =>
  useInfiniteQuery({
    queryKey: [...notificationsKey, 'pages', filter],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<NotificationListDto>(listPath(filter, 20, pageParam)),
    getNextPageParam: (last) => last.nextCursor,
  });

/** Marks the given notifications read, or all of them when none are given. */
export const useMarkRead = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) =>
      send<{ unreadCount: number }>('/me/notifications/read', 'POST', ids ? { ids } : {}),
    onSuccess: () => client.invalidateQueries({ queryKey: notificationsKey }),
  });
};

/**
 * Opens the live stream for as long as the component is mounted. A new notification refreshes
 * the lists; true means the stream is connected, false that it is down and the bell polls.
 */
export function useNotificationStream() {
  const client = useQueryClient();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    const refresh = () => void client.invalidateQueries({ queryKey: notificationsKey });
    return startNotificationStream({
      open: () =>
        new EventSource(`${env.NEXT_PUBLIC_API_URL}/me/notifications/stream`, {
          withCredentials: true,
        }),
      onNotification: refresh,
      // Catches up on anything that arrived while the stream was down.
      onOpen: () => {
        setConnected(true);
        refresh();
      },
      onDown: () => setConnected(false),
      // The stream cannot renew an expired session, but an ordinary request can.
      beforeReconnect: async () => {
        await api('/me/notifications?limit=1');
      },
    });
  }, [client]);
  return connected;
}
