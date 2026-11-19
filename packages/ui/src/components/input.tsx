import { LockIcon } from 'lucide-react';
import { useId, type ComponentProps } from 'react';
import { cn } from '@tnp/ui/lib/utils';
import { Tag } from '@tnp/ui/components/tag';

const fieldControl = cn(
  'w-full min-w-0 rounded-control border border-input bg-surface px-3 text-ink type-body md:type-body-dense',
  'placeholder:text-ink-muted focus-visible:border-ink',
  'aria-invalid:border-danger',
  'disabled:cursor-not-allowed disabled:bg-muted disabled:text-ink-muted',
);

type InputProps = ComponentProps<'input'> & {
  /** Verified value: read-only, cream fill, lock icon and "Verified" tag. */
  locked?: boolean;
};

function Input({ className, type, locked = false, ...props }: InputProps) {
  const tagId = useId();
  const input = (
    <input
      type={type}
      data-slot="input"
      className={cn(fieldControl, 'h-11 py-2.5', locked && 'bg-muted pr-32', className)}
      {...props}
      readOnly={locked || props.readOnly}
      aria-describedby={
        locked
          ? [props['aria-describedby'], tagId].filter(Boolean).join(' ')
          : props['aria-describedby']
      }
    />
  );
  if (!locked) return input;

  return (
    <div data-slot="input-locked" className="relative">
      {input}
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center gap-2 text-ink-muted">
        <LockIcon aria-hidden className="size-4" />
        <Tag id={tagId} className="bg-surface">
          Verified
        </Tag>
      </span>
    </div>
  );
}

export { fieldControl, Input, type InputProps };
