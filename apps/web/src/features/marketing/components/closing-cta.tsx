import { Button } from '@tnp/ui/components/button';
import Link from 'next/link';
import { TRIAL_HREF } from '../nav';

export function ClosingCta() {
  return (
    <section
      aria-labelledby="closing-cta"
      className="dark border-t border-line bg-surface text-ink"
    >
      <div className="mx-auto flex max-w-7xl flex-col items-start gap-8 px-4 py-16 sm:px-6 lg:py-32">
        <h2 id="closing-cta" className="type-display">
          Run your next placement season here.
        </h2>
        <p className="max-w-measure type-body text-ink-muted">
          Start with your college name and work email. Your first batch walks in from the
          allow-list.
        </p>
        <Button asChild>
          <Link href={TRIAL_HREF}>Start free trial</Link>
        </Button>
      </div>
    </section>
  );
}
