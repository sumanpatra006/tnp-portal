'use client';

import type { MyApplicationDto, MyOfferDto } from '@tnp/shared';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusTag,
  toast,
} from '@tnp/ui';
import { CheckIcon, CircleDotIcon, XIcon } from 'lucide-react';
import Link from 'next/link';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { formatWhen } from '@/features/drives/labels';
import { formatLpa, formatStipend } from '@/lib/money';
import { useMyApplications, useMyOffers, useWithdraw } from '../api';
import { APPLICATION_STATUS_LABEL, EVENT_LABEL, OFFER_STATUS_LABEL, stageOf } from '../labels';

const linkClass =
  'text-ink underline underline-offset-[3px] focus-visible:outline-2 focus-visible:outline-ink';

const RUNNING = new Set(['APPLIED', 'SHORTLISTED', 'IN_ROUNDS']);

/** One mark per round: qualified, out, the round the student is in now, or still ahead. */
function RoundProgress({ a }: { a: MyApplicationDto }) {
  if (a.rounds.length === 0) return null;
  // A round is current only once the drive's rounds have started.
  const current =
    RUNNING.has(a.status) && a.drive.status === 'IN_PROGRESS'
      ? a.rounds.find((r) => r.outcome === null)
      : undefined;
  return (
    <ol aria-label="Rounds" className="flex flex-wrap gap-x-4 gap-y-1 type-body-dense">
      {a.rounds.map((r) => {
        const state =
          r.outcome === 'QUALIFIED'
            ? 'Qualified'
            : r.outcome === 'ABSENT'
              ? 'Absent'
              : r.outcome === 'REJECTED'
                ? 'Not selected'
                : r.id === current?.id
                  ? 'Current round'
                  : 'Not reached';
        const Icon =
          r.outcome === 'QUALIFIED'
            ? CheckIcon
            : r.outcome
              ? XIcon
              : r.id === current?.id
                ? CircleDotIcon
                : null;
        return (
          <li key={r.id} className="inline-flex items-center gap-1.5 text-ink">
            {Icon ? (
              <Icon aria-hidden className="size-4" />
            ) : (
              <span aria-hidden className="size-4" />
            )}
            <span className={r.outcome || r.id === current?.id ? 'text-ink' : 'text-ink-muted'}>
              {r.name}
            </span>
            <span className="sr-only">: {state}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Withdraw({ a }: { a: MyApplicationDto }) {
  const withdraw = useWithdraw();
  return (
    <>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button
            variant="destructive"
            size="sm"
            disabled={withdraw.isPending}
            className="self-start"
          >
            Withdraw<span className="sr-only"> from {a.drive.title}</span>
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Withdraw from {a.drive.title}?</AlertDialogTitle>
            <AlertDialogDescription>
              You can apply again only while registration is open. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep my application</AlertDialogCancel>
            <AlertDialogAction
              // The card loses this button once withdrawn, so the result is awaited.
              onClick={() =>
                void withdraw
                  .mutateAsync(a.id)
                  .then(() => toast.success(`Withdrew from ${a.drive.title}.`))
                  .catch(() => undefined)
              }
            >
              Withdraw
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {withdraw.isError && <FormAlert>{errorMessage(withdraw.error)}</FormAlert>}
    </>
  );
}

function ApplicationCard({ a, offer }: { a: MyApplicationDto; offer?: MyOfferDto }) {
  const pay = [
    a.jobProfile.ctcPaise !== null && formatLpa(a.jobProfile.ctcPaise),
    a.jobProfile.stipendPaise !== null && formatStipend(a.jobProfile.stipendPaise),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <li className="flex flex-col gap-3 rounded-sheet border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <h2 className="type-label text-ink">
            <Link
              href={`/student/drives/${a.drive.id}`}
              className="hover:underline focus-visible:outline-2 focus-visible:outline-ink"
            >
              {a.drive.title}
            </Link>
          </h2>
          <span className="type-body-dense text-ink-muted">
            {a.drive.company.name} · {a.jobProfile.title}
            {pay && <span className="tabular-nums"> · {pay}</span>}
          </span>
        </div>
        <StatusTag stage={stageOf(a.status, offer?.status)}>
          {offer?.status === 'ACCEPTED' ? 'Placed' : APPLICATION_STATUS_LABEL[a.status]}
        </StatusTag>
      </div>
      <RoundProgress a={a} />
      {offer && (
        <p className="type-body-dense text-ink">
          Offer: {OFFER_STATUS_LABEL[offer.status]}.{' '}
          <Link href={`/student/offers/${offer.id}`} className={linkClass}>
            See the offer
          </Link>
        </p>
      )}
      <details className="group">
        <summary className="min-h-11 cursor-pointer type-body-dense text-ink-muted marker:text-ink-muted hover:text-ink">
          History
        </summary>
        <ol className="flex flex-col gap-1 pt-1 type-body-dense">
          {a.events.map((e) => (
            <li key={e.createdAt + e.event} className="flex flex-wrap gap-x-3">
              <span className="text-ink">
                {EVENT_LABEL[e.event] ?? e.event}
                {e.note && <span className="text-ink-muted"> · {e.note}</span>}
              </span>
              <span className="text-ink-muted tabular-nums">{formatWhen(e.createdAt)}</span>
            </li>
          ))}
        </ol>
      </details>
      {a.canWithdraw && <Withdraw a={a} />}
    </li>
  );
}

export function ApplicationsScreen() {
  const applications = useMyApplications();
  const offers = useMyOffers();
  const byApplication = new Map((offers.data ?? []).map((o) => [o.applicationId, o]));
  const list = applications.data ?? [];
  const counts = {
    selected: list.filter((a) => a.status === 'SELECTED').length,
    running: list.filter((a) => RUNNING.has(a.status)).length,
    out: list.filter((a) => a.status === 'REJECTED').length,
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="type-headline text-ink">Applications</h1>
        <p className="max-w-measure type-body text-ink-muted">
          Where each application stands, round by round.
        </p>
      </header>

      {applications.isPending ? (
        <div className="flex flex-col gap-3" aria-busy>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : applications.isError ? (
        <ErrorState
          title="Your applications could not be loaded"
          description={errorMessage(applications.error)}
          action={
            <Button variant="secondary" onClick={() => void applications.refetch()}>
              Try again
            </Button>
          }
        />
      ) : list.length === 0 ? (
        <EmptyState
          title="No applications yet"
          description="Apply from a drive's page. Your applications and their rounds show up here."
          action={
            <Button variant="secondary" asChild>
              <Link href="/student/drives">See open drives</Link>
            </Button>
          }
        />
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-2" aria-label="Summary">
            {(
              [
                ['selected', 'Selected', counts.selected],
                ['shortlisted', 'In the running', counts.running],
                ['not_selected', 'Not selected', counts.out],
              ] as const
            ).map(([stage, label, n]) => (
              <div
                key={label}
                className="flex flex-col gap-1 rounded-sheet border border-line bg-surface p-3"
              >
                <dt>
                  <StatusTag stage={stage}>{label}</StatusTag>
                </dt>
                <dd className="type-title text-ink tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
          <ul className="grid gap-3 lg:grid-cols-2">
            {list.map((a) => (
              <ApplicationCard key={a.id} a={a} offer={byApplication.get(a.id)} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
