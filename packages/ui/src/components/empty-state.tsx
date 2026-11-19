import type { ReactNode } from 'react';
import { cn } from '@tnp/ui/lib/utils';

type EmptyStateProps = {
  title: ReactNode;
  description?: ReactNode;
  /** One action at most. */
  action?: ReactNode;
  /** Decorative art, framed in the arch. */
  illustration?: ReactNode;
  className?: string;
};

function EmptyState({ title, description, action, illustration, className }: EmptyStateProps) {
  return (
    <section
      data-slot="empty-state"
      className={cn('flex flex-col items-center gap-6 px-6 py-16 text-center', className)}
    >
      <div
        aria-hidden
        className="flex h-36 w-28 items-end justify-center overflow-hidden rounded-arch bg-muted"
      >
        {illustration}
      </div>
      <div className="flex max-w-measure flex-col gap-3">
        <h2 className="type-headline text-ink">{title}</h2>
        {description && <p className="type-body text-ink-muted">{description}</p>}
      </div>
      {action}
    </section>
  );
}

export { EmptyState, type EmptyStateProps };
