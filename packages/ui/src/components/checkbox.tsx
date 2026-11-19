'use client';

import { CheckIcon, MinusIcon } from 'lucide-react';
import { Checkbox as CheckboxPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@tnp/ui/lib/utils';

/** 20px box; the pseudo-element extends the hit area to 44px. */
const choiceControl = cn(
  "peer relative flex size-5 shrink-0 items-center justify-center border border-input bg-surface after:absolute after:-inset-3 after:content-['']",
  'data-[state=checked]:border-ink data-[state=checked]:bg-ink data-[state=checked]:text-surface',
  'data-[state=indeterminate]:border-ink data-[state=indeterminate]:bg-ink data-[state=indeterminate]:text-surface',
  'aria-invalid:border-danger',
  'disabled:cursor-not-allowed disabled:border-line disabled:bg-muted data-[state=checked]:disabled:bg-ink-muted',
);

function Checkbox({ className, ...props }: ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(choiceControl, 'rounded-tag', className)}
      {...props}
    >
      <CheckboxPrimitive.Indicator data-slot="checkbox-indicator" className="group">
        <CheckIcon
          aria-hidden
          className="size-4 group-data-[state=indeterminate]:hidden"
          strokeWidth={2.5}
        />
        <MinusIcon
          aria-hidden
          className="hidden size-4 group-data-[state=indeterminate]:block"
          strokeWidth={2.5}
        />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox, choiceControl };
