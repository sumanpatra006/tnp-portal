'use client';

import { GRACE_DAYS, type BillingOverview } from '@tnp/shared';
import { Button, ErrorState, Skeleton, Tag } from '@tnp/ui';
import { differenceInCalendarDays, format } from 'date-fns';
import { CreditCardIcon } from 'lucide-react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { ApiError } from '@/lib/api';
import { useBilling, useCheckout } from '../api';

const date = (iso: string) => format(new Date(iso), 'd MMM yyyy');
const rupees = (paise: number, currency: string) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(paise / 100);

const CHECKOUT_MESSAGES: Record<string, string> = {
  BILLING_NOT_CONFIGURED: 'Payments are not set up yet. Contact us to subscribe.',
  PLAN_NOT_AVAILABLE: 'This plan cannot be bought online yet. Contact us to subscribe.',
};

/** One sentence on where the subscription stands, in the college's terms. */
function statusLine(s: NonNullable<BillingOverview['subscription']>) {
  const today = new Date();
  switch (s.status) {
    case 'TRIALING': {
      if (s.readOnly || !s.trialEndsAt)
        return 'Your free trial has ended. The portal is read-only.';
      const days = differenceInCalendarDays(new Date(s.trialEndsAt), today);
      return `Free trial: ${days} ${days === 1 ? 'day' : 'days'} left, until ${date(s.trialEndsAt)}.`;
    }
    case 'ACTIVE':
      return s.currentPeriodEnd
        ? `Active. The current period runs until ${date(s.currentPeriodEnd)}.`
        : 'Active.';
    case 'PAST_DUE': {
      const until = s.pastDueAt
        ? ` until ${date(new Date(new Date(s.pastDueAt).getTime() + GRACE_DAYS * 86_400_000).toISOString())}`
        : '';
      return `The last payment failed. Everything keeps working${until}; then the portal becomes read-only.`;
    }
    case 'READ_ONLY':
      return 'The payment is overdue, so the portal is read-only. Subscribe to switch everything back on.';
    case 'CANCELLED':
      return s.readOnly
        ? 'The subscription is cancelled and the portal is read-only.'
        : `The subscription is cancelled. It works until ${s.currentPeriodEnd ? date(s.currentPeriodEnd) : 'the period ends'}.`;
  }
}

export function BillingView() {
  const billing = useBilling();
  const checkout = useCheckout();

  if (billing.isPending) {
    return (
      <div className="flex flex-col gap-4" aria-busy>
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (billing.isError) {
    return (
      <ErrorState
        title="Billing could not be loaded"
        description={errorMessage(billing.error)}
        action={
          <Button variant="secondary" onClick={() => void billing.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }

  const { subscription, plans, invoices } = billing.data;
  const subscribe = (planCode: string) =>
    checkout.mutate(planCode, {
      // Razorpay's hosted page; the plan changes only when Razorpay confirms the payment to us.
      onSuccess: ({ shortUrl }) => window.location.assign(shortUrl),
    });
  const checkoutError =
    checkout.error instanceof ApiError && CHECKOUT_MESSAGES[checkout.error.code]
      ? CHECKOUT_MESSAGES[checkout.error.code]
      : checkout.error && errorMessage(checkout.error);

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="current-plan" className="flex flex-col gap-2">
        <h2 id="current-plan" className="type-title text-ink">
          Current plan
        </h2>
        {subscription ? (
          <>
            <p className="flex items-center gap-2 type-body text-ink">
              {subscription.planName}
              {subscription.readOnly && <Tag>Read-only</Tag>}
            </p>
            <p className="max-w-measure type-body text-ink-muted">{statusLine(subscription)}</p>
          </>
        ) : (
          <p className="type-body text-ink-muted">No subscription yet.</p>
        )}
      </section>

      <section aria-labelledby="plans" className="flex flex-col gap-3">
        <h2 id="plans" className="type-title text-ink">
          Plans
        </h2>
        {checkoutError && <FormAlert>{checkoutError}</FormAlert>}
        <ul className="divide-y divide-line rounded-sheet border border-line">
          {plans.map((plan) => (
            <li key={plan.code} className="flex min-h-14 items-center justify-between gap-4 px-4">
              <span className="type-body text-ink">{plan.name}</span>
              {plan.available ? (
                <Button
                  variant="secondary"
                  icon={CreditCardIcon}
                  loading={checkout.isPending && checkout.variables === plan.code}
                  onClick={() => subscribe(plan.code)}
                >
                  {subscription?.planCode === plan.code && !subscription.readOnly
                    ? 'Renew'
                    : 'Subscribe'}
                </Button>
              ) : (
                <span className="type-body-dense text-ink-muted">Contact us to subscribe</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="invoices" className="flex flex-col gap-3">
        <h2 id="invoices" className="type-title text-ink">
          Invoices
        </h2>
        {invoices.length === 0 ? (
          <p className="type-body text-ink-muted">
            No invoices yet. They appear here after each payment.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-sheet border border-line">
            <table className="w-full type-body-dense">
              <thead className="bg-muted text-left">
                <tr>
                  <th scope="col" className="h-10 px-3 type-label">
                    Date
                  </th>
                  <th scope="col" className="h-10 px-3 text-right type-label">
                    Amount
                  </th>
                  <th scope="col" className="h-10 px-3 type-label">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((invoice) => (
                  <tr key={invoice.id} className="border-t border-line">
                    <td className="h-10 px-3">{date(invoice.issuedAt)}</td>
                    <td className="h-10 px-3 text-right tabular-nums">
                      {rupees(invoice.amountPaise, invoice.currency)}
                    </td>
                    <td className="h-10 px-3">
                      {invoice.status === 'PAID'
                        ? 'Paid'
                        : invoice.status === 'DUE'
                          ? 'Due'
                          : 'Failed'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
