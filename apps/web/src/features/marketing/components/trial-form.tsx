import { Button } from '@tnp/ui/components/button';
import { Field } from '@tnp/ui/components/field';
import { Input } from '@tnp/ui/components/input';
import { cn } from '@tnp/ui/lib/utils';

/** Hands the college name and email to the sign-up page, which asks for the rest. No JS needed. */
export function TrialForm({ className }: { className?: string }) {
  return (
    <form
      id="start-trial"
      action="/onboarding/start"
      method="get"
      aria-label="Start a free trial"
      className={cn('grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]', className)}
    >
      <Field label="College name">
        <Input name="collegeName" autoComplete="organization" required maxLength={200} />
      </Field>
      <Field label="Work email">
        <Input name="email" type="email" autoComplete="email" required maxLength={200} />
      </Field>
      <Button type="submit" className="col-span-full sm:col-span-1">
        Start free trial
      </Button>
    </form>
  );
}
