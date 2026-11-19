'use client';

import { Toaster as Sonner, type ToasterProps } from 'sonner';
import { buttonVariants } from '@tnp/ui/components/button';
import { floatingSurface } from '@tnp/ui/components/dialog';
import { cn } from '@tnp/ui/lib/utils';

function Toaster(props: ToasterProps) {
  return (
    <Sonner
      position="bottom-right"
      toastOptions={{
        unstyled: true,
        classNames: {
          toast: cn(floatingSurface, 'flex w-(--width) items-start gap-3 p-4'),
          title: 'type-label text-ink',
          description: 'mt-1 type-body-dense text-ink-muted',
          icon: 'mt-0.5 [&_svg]:size-4',
          error: '[&_[data-icon]]:text-danger',
          success: '[&_[data-icon]]:text-success',
          warning: '[&_[data-icon]]:text-warning',
          actionButton: cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'ml-auto'),
          cancelButton: buttonVariants({ variant: 'ghost', size: 'sm' }),
        },
      }}
      {...props}
    />
  );
}

export { toast } from 'sonner';
export { Toaster };
