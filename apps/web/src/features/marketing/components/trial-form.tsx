import { Button } from '@tnp/ui/components/button';
import { Field } from '@tnp/ui/components/field';
import { Input } from '@tnp/ui/components/input';
import { cn } from '@tnp/ui/lib/utils';

// shortcut: disabled until institution sign-up (#37) exists; wire it to that endpoint then.
export function TrialForm({ className }: { className?: string }) {
  return (
    <form
      id="start-trial"
      aria-label="Start a free trial"
      aria-describedby="trial-note"
      className={cn('grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]', className)}
    >
      <Field label="College name">
        <Input name="collegeName" autoComplete="organization" disabled />
      </Field>
      <Field label="Work email">
        <Input name="email" type="email" autoComplete="email" disabled />
      </Field>
      <Button type="submit" disabled className="col-span-full max-sm:order-1 sm:col-span-1">
        Start free trial
      </Button>
      {/* Above the button on phones, so the reason it is off stays in the first viewport. */}
      <p id="trial-note" className="col-span-full type-body-dense text-ink-muted">
        Coming soon: trial sign-up is not open yet.
      </p>
    </form>
  );
}
