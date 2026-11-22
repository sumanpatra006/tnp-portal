'use client';

import type { MyOfferDto } from '@tnp/shared';
import { Button, EmptyState, ErrorState, Skeleton, Tag } from '@tnp/ui';
import { formatDistanceToNowStrict } from 'date-fns';
import Link from 'next/link';
import { errorMessage } from '@/features/auth/errors';
import { formatLpa, formatStipend } from '@/lib/money';
import { useMyOffers } from '../api';
import { OFFER_STATUS_LABEL } from '../labels';

export const offerPay = (o: Pick<MyOfferDto, 'ctcPaise' | 'stipendPaise'>) =>
  [
    o.ctcPaise !== null && `${formatLpa(o.ctcPaise)} CTC`,
    o.stipendPaise !== null && `Stipend ${formatStipend(o.stipendPaise)}`,
  ]
    .filter(Boolean)
    .join(' · ');

export function OffersScreen() {
  const offers = useMyOffers();
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="type-headline text-ink">Offers</h1>
        <p className="max-w-measure type-body text-ink-muted">
          Offers from companies you were selected by. Answer each before its deadline.
        </p>
      </header>
      {offers.isPending ? (
        <Skeleton className="h-32 w-full" />
      ) : offers.isError ? (
        <ErrorState
          title="Your offers could not be loaded"
          description={errorMessage(offers.error)}
          action={
            <Button variant="secondary" onClick={() => void offers.refetch()}>
              Try again
            </Button>
          }
        />
      ) : offers.data.length === 0 ? (
        <EmptyState
          title="No offers yet"
          description="When a company selects you and T&P records the offer, it appears here."
        />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {offers.data.map((o) => (
            <li
              key={o.id}
              className="relative flex flex-col gap-2 rounded-sheet border border-line bg-surface p-4 focus-within:outline-2 focus-within:outline-ink"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col">
                  <h2 className="type-label text-ink">
                    <Link
                      href={`/student/offers/${o.id}`}
                      className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
                    >
                      {o.drive.company.name}
                    </Link>
                  </h2>
                  <span className="type-body-dense text-ink-muted">{o.jobProfile.title}</span>
                </div>
                <Tag>{OFFER_STATUS_LABEL[o.status]}</Tag>
              </div>
              <p className="type-body-dense text-ink tabular-nums">{offerPay(o)}</p>
              {o.status === 'ISSUED' && (
                <p className="type-body-dense text-ink-muted">
                  Answer within {formatDistanceToNowStrict(new Date(o.acceptBy))}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
