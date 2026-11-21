import { cn } from '@tnp/ui/lib/utils';
import type { ReactNode } from 'react';

const GROUNDS = {
  navy: 'dark bg-surface',
  cream: 'bg-surface-raised',
  white: 'bg-surface',
} as const;

export type Ground = keyof typeof GROUNDS;

/** A full-bleed marketing section on the 12-column grid. */
export function Section({
  ground,
  labelledBy,
  className,
  children,
}: {
  ground: Ground;
  labelledBy: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    // The rule separates neighbours that share a ground in dark mode.
    <section
      aria-labelledby={labelledBy}
      className={cn(GROUNDS[ground], 'border-t border-line text-ink')}
    >
      <div
        className={cn(
          'mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:py-32',
          className,
        )}
      >
        {children}
      </div>
    </section>
  );
}

/** The navy opener of an inner marketing page; it holds the page's only h1. */
export function PageIntro({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-labelledby="page-title" className="dark bg-surface text-ink">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-16 sm:px-6 lg:py-24">
        <h1 id="page-title" className="max-w-5xl type-display">
          {title}
        </h1>
        <div className="flex max-w-measure flex-col gap-4 type-body text-ink-muted">{children}</div>
      </div>
    </section>
  );
}

export function Sheet({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn('rounded-sheet border border-line bg-surface', className)}>{children}</div>
  );
}
