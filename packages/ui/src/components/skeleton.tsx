import type { ComponentProps } from 'react';
import { cn } from '@tnp/ui/lib/utils';

function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn('animate-pulse rounded-control bg-muted motion-reduce:animate-none', className)}
      {...props}
    />
  );
}

export { Skeleton };
