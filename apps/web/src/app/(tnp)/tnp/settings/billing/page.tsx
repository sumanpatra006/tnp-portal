import type { Metadata } from 'next';
import { BillingView } from '@/features/billing/components/billing-view';

export const metadata: Metadata = { title: 'Billing' };

export default function BillingPage() {
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="type-headline text-ink">Billing</h1>
        <p className="max-w-measure type-body text-ink-muted">
          Your college’s plan, payments and invoices. Payments go through Razorpay.
        </p>
      </header>
      <BillingView />
    </div>
  );
}
