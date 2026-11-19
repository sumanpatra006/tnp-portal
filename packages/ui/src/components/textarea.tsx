import type { ComponentProps } from 'react';
import { cn } from '@tnp/ui/lib/utils';
import { fieldControl } from '@tnp/ui/components/input';

function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(fieldControl, 'field-sizing-content min-h-24 py-2.5', className)}
      {...props}
    />
  );
}

export { Textarea };
