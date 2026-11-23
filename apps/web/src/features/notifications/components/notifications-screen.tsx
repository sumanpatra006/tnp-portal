'use client';

import type { NotificationType } from '@tnp/shared';
import {
  Button,
  EmptyState,
  ErrorState,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@tnp/ui';
import { useId, useState } from 'react';
import { errorMessage } from '@/features/auth/errors';
import { useMarkRead, useNotificationPages, type NotificationFilter } from '../api';
import { NOTIFICATION_TYPE_LABEL } from '../labels';
import { NotificationItem } from './notification-item';

// Keys of the label map (labels.test.ts keeps them equal to @tnp/shared), so zod is not loaded here.
const TYPES = Object.keys(NOTIFICATION_TYPE_LABEL) as NotificationType[];

export function NotificationsScreen() {
  const typeId = useId();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [type, setType] = useState<NotificationType | 'ALL'>('ALL');
  const filter: NotificationFilter = {
    ...(unreadOnly ? { unread: true } : {}),
    ...(type === 'ALL' ? {} : { type }),
  };
  const pages = useNotificationPages(filter);
  const markRead = useMarkRead();
  const items = pages.data?.pages.flatMap((p) => p.data) ?? [];
  const unread = pages.data?.pages[0]?.unreadCount ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <h1 className="type-headline text-ink">Notifications</h1>
          <p className="max-w-measure type-body text-ink-muted">
            Updates about drives, applications, offers and your profile, newest first.
          </p>
        </div>
        <Button
          variant="ghost"
          disabled={unread === 0 || markRead.isPending}
          onClick={() => markRead.mutate(undefined)}
        >
          Mark all read
        </Button>
      </header>

      <div className="flex flex-wrap items-end gap-4">
        <div className="flex gap-1" role="group" aria-label="Show">
          <Button
            variant={unreadOnly ? 'ghost' : 'secondary'}
            aria-pressed={!unreadOnly}
            onClick={() => setUnreadOnly(false)}
          >
            All
          </Button>
          <Button
            variant={unreadOnly ? 'secondary' : 'ghost'}
            aria-pressed={unreadOnly}
            onClick={() => setUnreadOnly(true)}
          >
            Unread{unread > 0 ? ` (${unread})` : ''}
          </Button>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={typeId}>Kind</Label>
          <Select value={type} onValueChange={(v) => setType(v as NotificationType | 'ALL')}>
            <SelectTrigger id={typeId} className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All kinds</SelectItem>
              {TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {NOTIFICATION_TYPE_LABEL[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {pages.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : pages.isError ? (
        <ErrorState
          title="Your notifications could not be loaded"
          description={errorMessage(pages.error)}
          action={
            <Button variant="secondary" onClick={() => void pages.refetch()}>
              Try again
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          title={unreadOnly || type !== 'ALL' ? 'Nothing matches' : 'No notifications yet'}
          description={
            unreadOnly || type !== 'ALL'
              ? 'Try another filter.'
              : 'When a drive opens for you, a result comes in or an offer is made, it appears here.'
          }
        />
      ) : (
        <>
          <ul className="overflow-hidden rounded-sheet border border-line bg-surface">
            {items.map((n) => (
              <NotificationItem
                key={n.id}
                notification={n}
                onOpen={(item) => {
                  if (item.readAt === null) markRead.mutate([item.id]);
                }}
              />
            ))}
          </ul>
          {pages.hasNextPage && (
            <Button
              variant="secondary"
              className="self-start"
              disabled={pages.isFetchingNextPage}
              onClick={() => void pages.fetchNextPage()}
            >
              {pages.isFetchingNextPage ? 'Loading…' : 'Show more'}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
