import { Button } from '@tnp/ui/components/button';
import { CheckIcon } from 'lucide-react';
import Link from 'next/link';
import { PLANS, type Plan } from '@/config/plans';
import { PageIntro, Section, Sheet } from '@/features/marketing/components/section';
import { pageMetadata } from '@/features/marketing/metadata';

export const metadata = pageMetadata({
  title: 'Pricing',
  description: 'One plan per college, covering students, the T&P cell, recruiters and admins.',
  path: '/pricing',
});

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const price = (plan: Plan) =>
  plan.pricePaise === null ? 'Contact us' : `${inr.format(plan.pricePaise / 100)} a year`;

export default function PricingPage() {
  return (
    <>
      <PageIntro title="One plan for the whole placement cell">
        <p>
          Prices are not published yet. Tell us about your college and its batch size, and we will
          send you a quote.
        </p>
      </PageIntro>
      {PLANS.map((plan) => (
        <Section key={plan.id} ground="cream" labelledBy={`plan-${plan.id}`}>
          <Sheet className="grid lg:col-span-12 lg:grid-cols-12">
            <div className="flex flex-col gap-6 border-b border-line p-6 sm:p-8 lg:col-span-4 lg:border-r lg:border-b-0">
              <div className="flex flex-col gap-2">
                <h2 id={`plan-${plan.id}`} className="type-headline">
                  {plan.name}
                </h2>
                <p className="type-body text-ink-muted">{plan.summary}</p>
              </div>
              <p className="type-title">{price(plan)}</p>
              <dl className="divide-y divide-line type-body-dense">
                {plan.limits.map(({ label, value }) => (
                  <div key={label} className="flex items-baseline justify-between gap-4 py-3">
                    <dt className="text-ink-muted">{label}</dt>
                    <dd className="type-label">{value}</dd>
                  </div>
                ))}
              </dl>
              <Button asChild variant="secondary" className="self-start">
                <Link href="/contact">Ask for a quote</Link>
              </Button>
            </div>
            <div className="grid gap-8 p-6 sm:grid-cols-2 sm:p-8 lg:col-span-8">
              {plan.includes.map(({ group, items }) => (
                <div key={group} className="flex flex-col gap-3">
                  <h3 className="type-title">{group}</h3>
                  <ul className="flex flex-col gap-2 type-body-dense">
                    {items.map((item) => (
                      <li key={item} className="flex gap-2">
                        <CheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Sheet>
        </Section>
      ))}
    </>
  );
}
