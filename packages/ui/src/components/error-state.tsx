import { CircleAlertIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@tnp/ui/lib/utils';

type ErrorStateProps = {
  /** What went wrong, in plain words. */
  title: ReactNode;
  description?: ReactNode;
  /** Usually a retry button. */
  action?: ReactNode;
  className?: string;
};

function ErrorState({ title, description, action, className }: ErrorStateProps) {
  return (
    <section
      data-slot="error-state"
      className={cn('flex flex-col items-center gap-4 px-6 py-16 text-center', className)}
    >
      <CircleAlertIcon aria-hidden className="size-8 text-danger" />
      <div className="flex max-w-measure flex-col gap-2">
        <h2 className="type-title text-ink">{title}</h2>
        {description && <p className="type-body text-ink-muted">{description}</p>}
      </div>
      {action}
    </section>
  );
}

export { ErrorState, type ErrorStateProps };
