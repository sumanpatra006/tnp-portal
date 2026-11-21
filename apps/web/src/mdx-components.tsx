import Link from 'next/link';
import type { ComponentProps } from 'react';

const link =
  'text-ink underline decoration-warm-highlight decoration-2 underline-offset-[3px] hover:decoration-ink';

const components = {
  h2: (props: ComponentProps<'h2'>) => <h2 className="mt-12 type-title first:mt-0" {...props} />,
  h3: (props: ComponentProps<'h3'>) => <h3 className="mt-8 type-label" {...props} />,
  p: (props: ComponentProps<'p'>) => <p className="mt-4 type-body text-ink-muted" {...props} />,
  ul: (props: ComponentProps<'ul'>) => (
    <ul className="mt-4 flex list-disc flex-col gap-2 pl-6 type-body text-ink-muted" {...props} />
  ),
  ol: (props: ComponentProps<'ol'>) => (
    <ol
      className="mt-4 flex list-decimal flex-col gap-2 pl-6 type-body text-ink-muted"
      {...props}
    />
  ),
  strong: (props: ComponentProps<'strong'>) => (
    <strong className="font-semibold text-ink" {...props} />
  ),
  a: ({ href = '', ...props }: ComponentProps<'a'>) =>
    href.startsWith('/') ? (
      <Link href={href} className={link} {...props} />
    ) : (
      <a href={href} className={link} rel="noreferrer" {...props} />
    ),
};

/** Prose from MDX files set in the design system's type styles. */
export function useMDXComponents() {
  return components;
}
