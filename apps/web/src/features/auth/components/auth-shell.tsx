import { STAGES, type Stage } from '@tnp/shared';
import { StoleStatusColumn } from '@tnp/ui';
import type { ReactNode } from 'react';
import { BRAND_NAME } from '@/config/brand';

// The procession, draft to placed, standing still.
const PROCESSION: Stage[] = STAGES.filter((s) => s !== 'not_selected' && s !== 'withdrawn');

type AuthShellProps = {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  /** Links under the form, e.g. "Forgot your password?". */
  footer?: ReactNode;
};

/** Split screen from 1024px: a navy brand panel and the form on white. One column below. */
export function AuthShell({ title, description, children, footer }: AuthShellProps) {
  return (
    <div className="min-h-dvh bg-surface lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside
        aria-hidden
        className="dark hidden flex-col justify-between border-r border-line bg-surface p-12 text-ink lg:flex"
      >
        <p className="type-headline uppercase">{BRAND_NAME}</p>
        <div className="flex items-end gap-5">
          {PROCESSION.map((stage) => (
            <StoleStatusColumn key={stage} stage={stage} label={stage} className="h-24 w-10" />
          ))}
        </div>
        <p className="max-w-measure type-body text-ink-muted">Campus placements, run end to end.</p>
      </aside>

      <main
        id="main"
        className="flex min-h-dvh items-center justify-center px-4 py-12 sm:px-8 lg:min-h-0"
      >
        <div className="flex w-full max-w-100 flex-col gap-8">
          <header className="flex flex-col gap-2">
            <p className="type-label text-ink-muted uppercase lg:hidden">{BRAND_NAME}</p>
            <h1 className="type-headline text-ink">{title}</h1>
            {description && <div className="type-body text-ink-muted">{description}</div>}
          </header>
          {children}
          {footer && <div className="flex flex-col gap-3 type-body-dense">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
