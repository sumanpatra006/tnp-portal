import type { ComponentProps } from 'react';
import { cn } from '@tnp/ui/lib/utils';

function Tag({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      data-slot="tag"
      className={cn(
        'inline-flex items-center gap-1 rounded-tag bg-muted px-2 py-0.5 type-label text-ink',
        className,
      )}
      {...props}
    />
  );
}

export { Tag };
