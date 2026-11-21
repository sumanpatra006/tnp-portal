import type { ReactNode } from 'react';

/** One profile section: a titled block the completeness rail can link to. */
export function Section({
  id,
  title,
  description,
  aside,
  children,
}: {
  id: string;
  title: string;
  description?: ReactNode;
  /** Shown beside the title, e.g. a Verified tag. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="flex scroll-mt-24 flex-col gap-5 border-t border-line pt-8 first:border-t-0 first:pt-0"
    >
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id={`${id}-title`} className="type-title text-ink">
            {title}
          </h2>
          {aside}
        </div>
        {description && (
          <p className="max-w-measure type-body-dense text-ink-muted">{description}</p>
        )}
      </header>
      {children}
    </section>
  );
}
