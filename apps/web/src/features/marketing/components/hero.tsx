import { Procession } from './procession';
import { TrialForm } from './trial-form';

/** Full-bleed navy in both themes: the batch walks across the top, the headline and trial form hold the bottom. */
export function Hero() {
  return (
    <section className="dark flex min-h-[calc(100svh-4rem)] flex-col gap-4 bg-surface pt-4 pb-12 text-ink sm:gap-10 sm:pt-10">
      <Procession className="h-48 sm:h-auto sm:min-h-48 sm:flex-1" />
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 sm:px-6 lg:gap-6">
        <h1 className="type-display">Walk every student from profile to offer.</h1>
        <div className="grid gap-4 lg:grid-cols-12 lg:items-start lg:gap-12">
          <p className="max-w-measure type-body text-ink-muted lg:col-span-5">
            One verified profile carries each student through eligibility, rounds and offers.
          </p>
          <TrialForm className="lg:col-span-7" />
        </div>
      </div>
    </section>
  );
}
