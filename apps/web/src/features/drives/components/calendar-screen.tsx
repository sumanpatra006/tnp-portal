'use client';

import type { CalendarItem } from '@tnp/shared';
import { Button, ErrorState, Skeleton } from '@tnp/ui';
import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  isValid,
  parseISO,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { ArrowLeftIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { errorMessage } from '@/features/auth/errors';
import { useCalendar } from '../api';

const WEEK = { weekStartsOn: 1 } as const;
const dayKey = (d: Date) => format(d, 'yyyy-MM-dd');

const what = (i: CalendarItem) =>
  i.kind === 'ROUND'
    ? `${i.roundName ?? 'Round'}: ${i.title}`
    : `${i.kind === 'REGISTRATION_OPENS' ? 'Opens' : 'Closes'}: ${i.title}`;

function Entry({ item }: { item: CalendarItem }) {
  return (
    <li>
      <Link
        href={`/tnp/drives/${item.driveId}`}
        className="block rounded-tag px-1 py-0.5 type-body-dense text-ink hover:bg-accent focus-visible:outline-2 focus-visible:outline-ink"
      >
        <span className="tabular-nums text-ink-muted">{format(new Date(item.at), 'HH:mm')}</span>{' '}
        {what(item)}
        <span className="text-ink-muted">
          {' '}
          · {item.companyName}
          {item.status === 'DRAFT' && ' (draft)'}
        </span>
      </Link>
    </li>
  );
}

export function CalendarScreen() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const view = params.get('view') === 'week' ? 'week' : 'month';
  const parsed = parseISO(params.get('date') ?? '');
  const anchor = isValid(parsed) ? parsed : new Date();

  const first =
    view === 'month' ? startOfWeek(startOfMonth(anchor), WEEK) : startOfWeek(anchor, WEEK);
  const last = view === 'month' ? endOfWeek(endOfMonth(anchor), WEEK) : endOfWeek(anchor, WEEK);
  const days = eachDayOfInterval({ start: first, end: last });
  const calendar = useCalendar(first.toISOString(), addDays(last, 1).toISOString());

  const byDay = new Map<string, CalendarItem[]>();
  for (const item of calendar.data ?? []) {
    const key = dayKey(new Date(item.at));
    byDay.set(key, [...(byDay.get(key) ?? []), item]);
  }

  const go = (next: { view?: string; date?: Date }) => {
    const q = new URLSearchParams(params);
    if (next.view) q.set('view', next.view);
    if (next.date) q.set('date', dayKey(next.date));
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };
  const step = (n: 1 | -1) =>
    go({ date: view === 'month' ? addMonths(anchor, n) : addWeeks(anchor, n) });
  const title =
    view === 'month'
      ? format(anchor, 'MMMM yyyy')
      : `${format(first, 'd MMM')} to ${format(last, 'd MMM yyyy')}`;
  const busyDays = days.filter((d) => byDay.has(dayKey(d)));

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <Link
          href="/tnp/drives"
          className="inline-flex min-h-11 items-center gap-1 self-start type-body-dense text-ink underline-offset-[3px] hover:underline focus-visible:outline-2 focus-visible:outline-ink"
        >
          <ArrowLeftIcon aria-hidden className="size-4" /> All drives
        </Link>
        <h1 className="type-headline text-ink">Calendar</h1>
        <p className="max-w-measure type-body text-ink-muted">
          When registration opens and closes, and when rounds take place. Cancelled drives are left
          out.
        </p>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            icon={ChevronLeftIcon}
            onClick={() => step(-1)}
            aria-label={`Previous ${view}`}
          />
          <h2 className="min-w-48 text-center type-title text-ink tabular-nums" aria-live="polite">
            {title}
          </h2>
          <Button
            variant="ghost"
            size="sm"
            icon={ChevronRightIcon}
            onClick={() => step(1)}
            aria-label={`Next ${view}`}
          />
          <Button variant="ghost" size="sm" onClick={() => go({ date: new Date() })}>
            Today
          </Button>
        </div>
        <div role="group" aria-label="View" className="flex gap-1">
          {(['month', 'week'] as const).map((v) => (
            <Button
              key={v}
              size="sm"
              variant={view === v ? 'secondary' : 'ghost'}
              aria-pressed={view === v}
              onClick={() => go({ view: v })}
            >
              {v === 'month' ? 'Month' : 'Week'}
            </Button>
          ))}
        </div>
      </div>

      {calendar.isPending ? (
        <Skeleton className="h-96 w-full" />
      ) : calendar.isError ? (
        <ErrorState
          title="The calendar could not be loaded"
          description={errorMessage(calendar.error)}
          action={
            <Button variant="secondary" onClick={() => void calendar.refetch()}>
              Try again
            </Button>
          }
        />
      ) : (
        <>
          {/* Phones: only the days that have something on. */}
          <div className="md:hidden">
            {busyDays.length === 0 ? (
              <p className="type-body text-ink-muted">Nothing scheduled in this {view}.</p>
            ) : (
              <ul className="flex flex-col gap-4">
                {busyDays.map((d) => (
                  <li key={dayKey(d)} className="flex flex-col gap-1">
                    <h3 className="type-label text-ink tabular-nums">{format(d, 'EEE d MMM')}</h3>
                    <ul className="flex flex-col gap-1">
                      {byDay.get(dayKey(d))?.map((item, n) => (
                        <Entry key={n} item={item} />
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <table className="hidden w-full table-fixed border-collapse md:table">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr>
                {days.slice(0, 7).map((d) => (
                  <th
                    key={d.toISOString()}
                    scope="col"
                    className="h-10 bg-muted type-label text-ink"
                  >
                    {format(d, 'EEE')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: days.length / 7 }, (_, w) => (
                <tr key={w}>
                  {days.slice(w * 7, w * 7 + 7).map((d) => {
                    const items = byDay.get(dayKey(d)) ?? [];
                    const outside = view === 'month' && !isSameMonth(d, anchor);
                    return (
                      <td
                        key={dayKey(d)}
                        className={`border border-line p-1 align-top ${view === 'week' ? 'h-64' : 'h-28'} ${outside ? 'bg-muted' : 'bg-surface'}`}
                      >
                        <div
                          className={`mb-1 type-body-dense tabular-nums ${isToday(d) ? 'font-semibold text-ink' : outside ? 'text-ink-muted' : 'text-ink'}`}
                        >
                          {format(d, 'd')}
                          {isToday(d) && <span className="sr-only"> (today)</span>}
                        </div>
                        {items.length > 0 && (
                          <ul className="flex flex-col gap-0.5">
                            {items.map((item, n) => (
                              <Entry key={n} item={item} />
                            ))}
                          </ul>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
