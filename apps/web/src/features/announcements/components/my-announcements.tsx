'use client';

import type { MyAnnouncementDto } from '@tnp/shared';
import { Button, EmptyState, ErrorState, Skeleton } from '@tnp/ui';
import { formatDistanceToNowStrict } from 'date-fns';
import Link from 'next/link';
import { errorMessage } from '@/features/auth/errors';
import { useMyAnnouncements } from '../api';

function Card({ a }: { a: MyAnnouncementDto }) {
  return (
    <li className="flex flex-col gap-1 rounded-sheet border border-line bg-surface p-4">
      <h2 className="type-label text-ink">{a.title}</h2>
      <p className="whitespace-pre-line type-body-dense text-ink">{a.body}</p>
      <time dateTime={a.publishedAt} className="type-body-dense text-ink-muted">
        {formatDistanceToNowStrict(new Date(a.publishedAt), { addSuffix: true })}
      </time>
    </li>
  );
}

/** The student's announcements; `limit` shows only the newest, with a link to the rest. */
export function MyAnnouncements({ limit }: { limit?: number }) {
  const list = useMyAnnouncements();
  if (list.isPending) return <Skeleton className="h-28 w-full" />;
  if (list.isError) {
    return (
      <ErrorState
        title="Your announcements could not be loaded"
        description={errorMessage(list.error)}
        action={
          <Button variant="secondary" onClick={() => void list.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  if (list.data.length === 0) {
    return (
      <EmptyState title="No announcements" description="Messages from your T&P cell appear here." />
    );
  }
  const shown = limit ? list.data.slice(0, limit) : list.data;
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {shown.map((a) => (
          <Card key={a.id} a={a} />
        ))}
      </ul>
      {limit && list.data.length > limit && (
        <Link
          href="/student/announcements"
          className="inline-flex min-h-11 items-center self-start type-label text-ink underline underline-offset-4"
        >
          See all {list.data.length} announcements
        </Link>
      )}
    </div>
  );
}
