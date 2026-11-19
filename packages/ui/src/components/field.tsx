import { CircleAlertIcon } from 'lucide-react';
import { cloneElement, useId, type ReactElement, type ReactNode } from 'react';
import { cn } from '@tnp/ui/lib/utils';
import { Label } from '@tnp/ui/components/label';

type FieldControlProps = {
  id?: string;
  disabled?: boolean;
  'aria-labelledby'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
};

type FieldProps = {
  label: ReactNode;
  hint?: ReactNode;
  /** Names the problem and the fix. Its presence marks the control invalid. */
  error?: ReactNode;
  /** `horizontal` puts the control before its label (checkbox, switch). */
  orientation?: 'vertical' | 'horizontal';
  className?: string;
  /** Exactly one control: Input, Textarea, Select, Checkbox, RadioGroup or Switch. */
  children: ReactElement<FieldControlProps>;
};

function Field({ label, hint, error, orientation = 'vertical', className, children }: FieldProps) {
  const base = useId();
  const controlId = children.props.id ?? `${base}-control`;
  const labelId = `${base}-label`;
  const hintId = `${base}-hint`;
  const errorId = `${base}-error`;
  const invalid = error != null && error !== false;
  const horizontal = orientation === 'horizontal';

  const describedBy = [children.props['aria-describedby'], hint && hintId, invalid && errorId]
    .filter(Boolean)
    .join(' ');

  const control = cloneElement(children, {
    id: controlId,
    'aria-labelledby': labelId,
    'aria-describedby': describedBy || undefined,
    'aria-invalid': invalid || undefined,
  });

  return (
    <div
      data-slot="field"
      data-invalid={invalid || undefined}
      data-disabled={children.props.disabled || undefined}
      className={cn(
        'group/field grid gap-2',
        horizontal && 'grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1',
        className,
      )}
    >
      {horizontal && control}
      <Label
        id={labelId}
        htmlFor={controlId}
        className="group-data-[disabled]/field:text-ink-muted"
      >
        {label}
      </Label>
      {!horizontal && control}
      {hint && (
        <p
          id={hintId}
          className={cn('type-body-dense text-ink-muted', horizontal && 'col-start-2')}
        >
          {hint}
        </p>
      )}
      {invalid && (
        <p
          id={errorId}
          className={cn(
            'flex items-start gap-1.5 type-body-dense text-danger',
            horizontal && 'col-start-2',
          )}
        >
          <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

export { Field, type FieldProps };
