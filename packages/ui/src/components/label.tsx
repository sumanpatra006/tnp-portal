'use client';

import { Label as LabelPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@tnp/ui/lib/utils';

function Label({ className, ...props }: ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn(
        'type-label text-ink select-none peer-disabled:cursor-not-allowed peer-disabled:text-ink-muted',
        className,
      )}
      {...props}
    />
  );
}

export { Label };
