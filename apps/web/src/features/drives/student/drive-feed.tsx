'use client';

import type { StudentDriveListItem } from '@tnp/shared';
import {
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  Field,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Tag,
} from '@tnp/ui';
import { ChevronLeftIcon, ChevronRightIcon, ClockIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { errorMessage } from '@/features/auth/errors';
import { useMyDrives } from '../api';
import { DRIVE_TYPE_LABEL } from '../labels';
import { EligibilityTag } from './eligibility-tag';
import { payText, timingText } from './format';

const ALL = 'all';
const PAGE = 20;

function DriveCard({ d }: { d: StudentDriveListItem }) {
  const [first, ...more] = d.reasons;
  return (
    <li className="relative flex flex-col gap-2 rounded-sheet border border-line bg-surface p-4 focus-within:outline-2 focus-within:outline-ink hover:border-stroke">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <h2 className="type-label text-ink">
            {/* The whole card is the link's target area. */}
            <Link
              href={`/student/drives/${d.id}`}
              className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
            >
              {d.title}
            </Link>
          </h2>
          <span className="type-body-dense text-ink-muted">{d.company.name}</span>
        </div>
        <EligibilityTag eligible={d.eligible} />
      </div>
      <p className="type-body-dense text-ink tabular-nums">{payText(d)}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 type-body-dense text-ink-muted">
        <span className="inline-flex items-center gap-1 tabular-nums">
          <ClockIcon aria-hidden className="size-4" />
          {timingText(d)}
        </span>
        <Tag>{DRIVE_TYPE_LABEL[d.type]}</Tag>
      </div>
      {first && (
        <p className="type-body-dense text-ink-muted">
          {first.message}
          {more.length > 0 && ` And ${more.length} more ${more.length === 1 ? 'rule' : 'rules'}.`}
        </p>
      )}
    </li>
  );
}

export function DriveFeed() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const type = params.get('type') ?? undefined;
  const eligibleOnly = params.get('eligible') === 'true';
  const cursor = params.get('cursor') ?? undefined;
  const trail = params.getAll('back');
  const drives = useMyDrives({
    type,
    eligible: eligibleOnly ? 'true' : undefined,
    cursor,
    limit: PAGE,
  });

  const set = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    // A new filter starts from the first page.
    next.delete('cursor');
    next.delete('back');
    for (const [k, v] of Object.entries(changes)) {
      if (v === undefined) next.delete(k);
      else next.set(k, v);
    }
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="type-headline text-ink">Drives</h1>
        <p className="max-w-measure type-body text-ink-muted">
          Every drive open now or coming up, and whether you can apply.
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <Field label="Kind" className="w-full sm:w-56">
          <Select
            value={type ?? ALL}
            onValueChange={(v) => set({ type: v === ALL ? undefined : v })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All kinds</SelectItem>
              {Object.entries(DRIVE_TYPE_LABEL).map(([v, label]) => (
                <SelectItem key={v} value={v}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Only drives I can apply to" orientation="horizontal" className="min-h-11">
          <Checkbox
            checked={eligibleOnly}
            onCheckedChange={(on) => set({ eligible: on === true ? 'true' : undefined })}
          />
        </Field>
      </div>

      {drives.isPending ? (
        <div className="flex flex-col gap-3" aria-busy>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-36 w-full" />
          ))}
        </div>
      ) : drives.isError ? (
        <ErrorState
          title="The drives could not be loaded"
          description={errorMessage(drives.error)}
          action={
            <Button variant="secondary" onClick={() => void drives.refetch()}>
              Try again
            </Button>
          }
        />
      ) : drives.data.data.length === 0 ? (
        <EmptyState
          title={type || eligibleOnly ? 'No drives match' : 'No drives right now'}
          description={
            type || eligibleOnly
              ? 'Clear the filters to see every drive.'
              : 'Drives appear here as soon as your T&P cell announces them.'
          }
        />
      ) : (
        <>
          <ul className="grid gap-3 lg:grid-cols-2">
            {drives.data.data.map((d) => (
              <DriveCard key={d.id} d={d} />
            ))}
          </ul>
          {(cursor || drives.data.nextCursor) && (
            <nav aria-label="Pages" className="flex justify-end gap-2">
              <Button
                variant="ghost"
                icon={ChevronLeftIcon}
                disabled={!cursor}
                onClick={() => {
                  const next = new URLSearchParams(params);
                  next.delete('back');
                  trail.slice(0, -1).forEach((c) => next.append('back', c));
                  const prev = trail.at(-1);
                  if (prev) next.set('cursor', prev);
                  else next.delete('cursor');
                  router.replace(`${pathname}?${next.toString()}`, { scroll: false });
                }}
              >
                Previous
              </Button>
              <Button
                variant="ghost"
                disabled={!drives.data.nextCursor}
                onClick={() => {
                  const next = new URLSearchParams(params);
                  if (cursor) next.append('back', cursor);
                  next.set('cursor', drives.data.nextCursor ?? '');
                  router.replace(`${pathname}?${next.toString()}`, { scroll: false });
                }}
              >
                Next
                <ChevronRightIcon aria-hidden className="size-4" />
              </Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
