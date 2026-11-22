'use client';

import type { MyOfferDto } from '@tnp/shared';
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
  ErrorState,
  Skeleton,
  Tag,
  toast,
} from '@tnp/ui';
import { formatDistanceToNowStrict } from 'date-fns';
import { ArrowLeftIcon, CheckIcon, CircleAlertIcon, ExternalLinkIcon } from 'lucide-react';
import Link from 'next/link';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { formatWhen } from '@/features/drives/labels';
import { ApiError } from '@/lib/api';
import { useAnswerOffer, useMyOffer } from '../api';
import { ACCEPT_PROBLEM_TEXT, OFFER_STATUS_LABEL } from '../labels';
import { offerPay } from './offers-screen';

const linkClass =
  'inline-flex items-center gap-1 text-ink underline underline-offset-[3px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink';

/** What accepting does, in plain words, from the college's placement policy. */
function consequence(o: MyOfferDto) {
  const n = o.ifAccepted.withdraws;
  const placed = 'You will be marked as placed.';
  if (n === 0) return `${placed} None of your other applications is affected.`;
  return `${placed} Accepting withdraws ${n} other ${n === 1 ? 'application' : 'applications'} still in the running, as your college’s placement policy requires.`;
}

function Answer({ o }: { o: MyOfferDto }) {
  const answer = useAnswerOffer();
  const blocked = o.ifAccepted.blockedBy;
  // This panel goes once the offer is answered, so the result is awaited, not called back.
  const ask = (kind: 'accept' | 'decline') =>
    void answer
      .mutateAsync({ id: o.id, answer: kind })
      .then(() =>
        toast.success(
          kind === 'accept'
            ? `You accepted the offer from ${o.drive.company.name}.`
            : 'Offer declined.',
        ),
      )
      .catch(() => undefined);
  return (
    <section
      aria-labelledby="answer-title"
      className="flex flex-col gap-3 rounded-sheet border border-line bg-muted p-4"
    >
      <h2 id="answer-title" className="type-title text-ink">
        Your answer
      </h2>
      <p className="type-body text-ink">
        Due by <span className="tabular-nums">{formatWhen(o.acceptBy)}</span> (
        {formatDistanceToNowStrict(new Date(o.acceptBy))} left). After that the offer expires.
      </p>
      {blocked ? (
        <p className="flex items-start gap-2 type-body text-ink">
          <CircleAlertIcon aria-hidden className="mt-1 size-4 shrink-0 text-danger" />
          {ACCEPT_PROBLEM_TEXT[blocked]}
        </p>
      ) : (
        <p className="type-body text-ink">{consequence(o)}</p>
      )}
      {answer.isError && (
        <FormAlert>
          {answer.error instanceof ApiError ? answer.error.message : errorMessage(answer.error)}
        </FormAlert>
      )}
      <div className="flex flex-wrap gap-2">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button icon={CheckIcon} disabled={Boolean(blocked)} loading={answer.isPending}>
              Accept offer
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Accept the offer from {o.drive.company.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                {consequence(o)} This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Not yet</AlertDialogCancel>
              <AlertDialogAction onClick={() => ask('accept')}>Accept offer</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="ghost" disabled={answer.isPending}>
              Decline
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Decline the offer from {o.drive.company.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                The company and T&P are told. You cannot accept it later.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction onClick={() => ask('decline')}>Decline</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </section>
  );
}

function Detail({ o }: { o: MyOfferDto }) {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Link
        href="/student/offers"
        className={`${linkClass} min-h-11 self-start no-underline hover:underline`}
      >
        <ArrowLeftIcon aria-hidden className="size-4" /> All offers
      </Link>
      <header className="flex flex-col gap-2">
        <h1 className="type-headline text-ink">{o.drive.company.name}</h1>
        <p className="type-body text-ink-muted">
          {o.jobProfile.title === o.drive.title
            ? o.jobProfile.title
            : `${o.jobProfile.title} · ${o.drive.title}`}
        </p>
        <Tag className="self-start">{OFFER_STATUS_LABEL[o.status]}</Tag>
      </header>
      <dl className="grid gap-x-6 gap-y-3 type-body sm:grid-cols-2">
        <div>
          <dt className="type-label text-ink-muted">Pay</dt>
          <dd className="text-ink tabular-nums">{offerPay(o) || 'Not stated'}</dd>
        </div>
        <div>
          <dt className="type-label text-ink-muted">Joining date</dt>
          <dd className="text-ink tabular-nums">
            {o.joiningDate
              ? new Date(`${o.joiningDate}T00:00:00`).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })
              : 'Not stated'}
          </dd>
        </div>
        <div>
          <dt className="type-label text-ink-muted">Offer letter</dt>
          <dd>
            {o.letterUrl ? (
              <a
                href={o.letterUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`${linkClass} min-h-11`}
              >
                Open the letter
                <ExternalLinkIcon aria-hidden className="size-4" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            ) : (
              <span className="text-ink-muted">Not attached</span>
            )}
          </dd>
        </div>
        {o.respondedAt && (
          <div>
            <dt className="type-label text-ink-muted">Answered</dt>
            <dd className="text-ink tabular-nums">{formatWhen(o.respondedAt)}</dd>
          </div>
        )}
      </dl>
      {o.status === 'ISSUED' && <Answer o={o} />}
    </div>
  );
}

export function OfferDetail({ id }: { id: string }) {
  const offer = useMyOffer(id);
  if (offer.isPending) return <Skeleton className="h-64 w-full max-w-3xl" />;
  if (offer.isError) {
    return (
      <ErrorState
        title="This offer could not be loaded"
        description={errorMessage(offer.error)}
        action={
          <Button variant="secondary" asChild>
            <Link href="/student/offers">All offers</Link>
          </Button>
        }
      />
    );
  }
  return <Detail o={offer.data} />;
}
