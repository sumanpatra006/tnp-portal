'use client';

import { Switch as SwitchPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@tnp/ui/lib/utils';

function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        // 24px track; the pseudo-element extends the hit area to 44px.
        "peer group/switch relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-transparent p-0.5 after:absolute after:inset-x-0 after:-inset-y-2.5 after:content-['']",
        'data-[state=checked]:bg-ink data-[state=unchecked]:bg-input',
        'aria-invalid:border-danger',
        'disabled:cursor-not-allowed disabled:bg-muted disabled:data-[state=checked]:bg-ink-muted',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block size-4.5 rounded-full bg-surface transition-transform duration-(--duration-fast) ease-out data-[state=checked]:translate-x-5"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
