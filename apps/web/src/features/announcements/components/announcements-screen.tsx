'use client';

import type { AnnouncementDto } from '@tnp/shared';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  EmptyState,
  ErrorState,
  Skeleton,
  Tag,
  toast,
} from '@tnp/ui';
import { format } from 'date-fns';
import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { errorMessage } from '@/features/auth/errors';
import { useDepartments } from '@/features/onboarding/api';
import { useAnnouncements, useDeleteAnnouncement } from '../api';
// Loaded when T&P opens it: the form carries the shared schemas.
const AnnouncementSheet = dynamic(() =>
  import('./announcement-sheet').then((m) => m.AnnouncementSheet),
);

const when = (iso: string) => format(new Date(iso), 'd MMM yyyy, h:mm a');

/** T&P's announcements: post, change and delete, with who each is for. */
export function AnnouncementsScreen() {
  const list = useAnnouncements();
  const departments = useDepartments();
  const remove = useDeleteAnnouncement();
  const [editing, setEditing] = useState<AnnouncementDto | 'new'>();
  const [deleting, setDeleting] = useState<AnnouncementDto>();

  const code = new Map((departments.data ?? []).map((d) => [d.id, d.code]));
  const audienceText = (a: AnnouncementDto) => {
    const parts = [
      a.audience.departmentIds?.length
        ? a.audience.departmentIds.map((id) => code.get(id) ?? 'a department').join(', ')
        : null,
      a.audience.graduationYears?.length
        ? `batch of ${a.audience.graduationYears.join(', ')}`
        : null,
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(' · ') : 'Every student';
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <h1 className="type-headline text-ink">Announcements</h1>
          <p className="max-w-measure type-body text-ink-muted">
            Messages to students, filtered by department and batch. They show on the student home
            page, and can be emailed too.
          </p>
        </div>
        <Button icon={PlusIcon} onClick={() => setEditing('new')}>
          New announcement
        </Button>
      </header>

      {list.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : list.isError ? (
        <ErrorState
          title="The announcements could not be loaded"
          description={errorMessage(list.error)}
          action={
            <Button variant="secondary" onClick={() => void list.refetch()}>
              Try again
            </Button>
          }
        />
      ) : list.data.length === 0 ? (
        <EmptyState
          title="No announcements yet"
          description="Post one to tell students about a drive, a deadline or an event."
          action={
            <Button icon={PlusIcon} onClick={() => setEditing('new')}>
              New announcement
            </Button>
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {list.data.map((a) => {
            const expired = a.expiresAt !== null && new Date(a.expiresAt) <= new Date();
            return (
              <li
                key={a.id}
                className="flex flex-col gap-2 rounded-sheet border border-line bg-surface p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className="type-label text-ink">{a.title}</h2>
                  <div className="flex flex-wrap gap-2">
                    {expired && <Tag>Expired</Tag>}
                    {a.emailed && <Tag>Emailed</Tag>}
                  </div>
                </div>
                <p className="line-clamp-3 whitespace-pre-line type-body-dense text-ink">
                  {a.body}
                </p>
                <p className="type-body-dense text-ink-muted">
                  For: {audienceText(a)} · Posted {when(a.publishedAt)}
                  {a.expiresAt && ` · ${expired ? 'Expired' : 'Until'} ${when(a.expiresAt)}`}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="ghost" icon={PencilIcon} onClick={() => setEditing(a)}>
                    Change
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={Trash2Icon}
                    onClick={() => setDeleting(a)}
                  >
                    Delete
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <AnnouncementSheet
          announcement={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(undefined)}
        />
      )}

      <AlertDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(undefined)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this announcement?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleting?.title}” disappears from every student’s page. Emails already sent stay
              sent.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                deleting &&
                remove.mutate(deleting.id, {
                  onSuccess: () => toast.success('Announcement deleted.'),
                  onError: (error) => toast.error(errorMessage(error)),
                })
              }
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
