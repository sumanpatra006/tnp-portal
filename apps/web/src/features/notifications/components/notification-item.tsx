import type { NotificationDto } from '@tnp/shared';
import { cn } from '@tnp/ui';
import { formatDistanceToNowStrict } from 'date-fns';
import Link from 'next/link';

/** One notification: its title and text, when it came, and whether it is still unread. */
export function NotificationItem({
  notification: n,
  onOpen,
}: {
  notification: NotificationDto;
  /** Called when the person follows it (to mark it read). */
  onOpen: (n: NotificationDto) => void;
}) {
  const unread = n.readAt === null;
  const content = (
    <>
      <span aria-hidden className={cn('mt-2 size-2 shrink-0 rounded-full', unread && 'bg-ink')} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn('type-body-dense text-ink', unread && 'font-semibold')}>
          {unread && <span className="sr-only">Unread: </span>}
          {n.title}
        </span>
        {n.body && <span className="line-clamp-2 type-body-dense text-ink-muted">{n.body}</span>}
        <time dateTime={n.createdAt} className="type-body-dense text-ink-muted tabular-nums">
          {formatDistanceToNowStrict(new Date(n.createdAt), { addSuffix: true })}
        </time>
      </span>
    </>
  );
  const row = 'flex min-h-11 items-start gap-3 px-4 py-3 text-left';
  return (
    <li className="border-b border-line last:border-b-0">
      {n.link ? (
        <Link
          href={n.link}
          onClick={() => onOpen(n)}
          className={cn(
            row,
            'hover:bg-surface-raised focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink',
          )}
        >
          {content}
        </Link>
      ) : (
        <button
          type="button"
          onClick={() => onOpen(n)}
          className={cn(
            row,
            'w-full hover:bg-surface-raised focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink',
          )}
        >
          {content}
        </button>
      )}
    </li>
  );
}
