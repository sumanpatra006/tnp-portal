'use client';

import { Button, Popover, PopoverContent, PopoverTrigger, Skeleton } from '@tnp/ui';
import { BellIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useMarkRead, useNotificationStream, useRecentNotifications } from '../api';
import { NotificationItem } from './notification-item';

/** The bell in the top bar: unread count, the newest notifications, mark all read. */
export function NotificationBell() {
  const streaming = useNotificationStream();
  const recent = useRecentNotifications(streaming);
  const markRead = useMarkRead();
  const [open, setOpen] = useState(false);
  const unread = recent.data?.unreadCount ?? 0;

  return (
    <>
      {/* Outside the popover so it announces a new arrival while the popover is closed. */}
      <span aria-live="polite" className="sr-only">
        {unread > 0 ? `${unread} unread notifications` : 'No unread notifications'}
      </span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            className="relative size-11 px-0"
            aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
          >
            <BellIcon aria-hidden />
            {unread > 0 && (
              <span
                aria-hidden
                className="absolute top-1.5 right-1 min-w-5 rounded-full bg-ink px-1 text-center type-label text-surface tabular-nums"
              >
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2">
            <h2 className="type-label text-ink">Notifications</h2>
            <Button
              variant="ghost"
              className="min-h-11"
              disabled={unread === 0 || markRead.isPending}
              onClick={() => markRead.mutate(undefined)}
            >
              Mark all read
            </Button>
          </div>
          {recent.isPending ? (
            <Skeleton className="m-4 h-20" />
          ) : recent.isError ? (
            <div className="flex flex-col items-start gap-2 p-4">
              <p className="type-body-dense text-ink">Your notifications could not be loaded.</p>
              <Button variant="secondary" onClick={() => void recent.refetch()}>
                Try again
              </Button>
            </div>
          ) : recent.data.data.length === 0 ? (
            <p className="p-4 type-body-dense text-ink-muted">
              Nothing yet. New updates appear here.
            </p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {recent.data.data.map((n) => (
                <NotificationItem
                  key={n.id}
                  notification={n}
                  onOpen={(item) => {
                    if (item.readAt === null) markRead.mutate([item.id]);
                    setOpen(false);
                  }}
                />
              ))}
            </ul>
          )}
          <div className="border-t border-line px-4 py-2">
            <Link
              href="/student/notifications"
              onClick={() => setOpen(false)}
              className="inline-flex min-h-11 items-center type-label text-ink underline underline-offset-4"
            >
              See all notifications
            </Link>
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}
