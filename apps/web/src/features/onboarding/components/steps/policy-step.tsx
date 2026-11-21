'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { lpaToPaise, paiseToLpa, placementPolicySchema, type PlacementPolicy } from '@tnp/shared';
import { Button, Field, Input, Spinner, Switch } from '@tnp/ui';
import { ArrowRightIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { z } from 'zod';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { usePolicy, useUpdatePolicy } from '../../api';
import { StepActions, type StepProps } from '../step-actions';

/** The form edits CTC in LPA as typed; the API stores paise. */
const formSchema = z
  .object({
    maxOffers: z.number('Enter a number.'),
    tiers: z.array(
      z.object({
        name: z.string(),
        minLpa: z.string().refine((v) => lpaToPaise(v) !== null, 'Enter LPA, like 6 or 12.5.'),
      }),
    ),
    blockAfterAccept: z.boolean(),
    allowUpgrade: z.boolean(),
  })
  .transform(({ tiers, ...rest }) => ({
    ...rest,
    tiers: tiers.map((t) => ({ name: t.name, minCtcPaise: lpaToPaise(t.minLpa) ?? 0 })),
  }))
  .pipe(placementPolicySchema);
type PolicyForm = z.input<typeof formSchema>;

const toForm = (policy: PlacementPolicy): PolicyForm => ({
  ...policy,
  tiers: policy.tiers.map((t) => ({ name: t.name, minLpa: paiseToLpa(t.minCtcPaise) })),
});

function PolicyFormView({ policy, next, skip, moving }: StepProps & { policy: PlacementPolicy }) {
  const save = useUpdatePolicy();
  const form = useForm<PolicyForm, unknown, PlacementPolicy>({
    resolver: zodResolver(formSchema),
    defaultValues: toForm(policy),
  });
  const tiers = useFieldArray({ control: form.control, name: 'tiers' });
  const { errors } = form.formState;
  const tierError = errors.tiers?.root?.message ?? errors.tiers?.message;

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) =>
        void form.handleSubmit(async (values) => {
          await save.mutateAsync(values);
          await next();
        })(event)
      }
    >
      <p className="max-w-measure type-body text-ink-muted">
        These rules decide who may still apply once students start getting offers. You can change
        them later.
      </p>
      {save.isError && <FormAlert>{errorMessage(save.error)}</FormAlert>}

      <Field
        label="Offers a student may hold"
        hint="Students who reach this many offers cannot apply again."
        error={errors.maxOffers?.message}
      >
        <Input
          type="number"
          min={1}
          max={20}
          inputMode="numeric"
          className="sm:max-w-32"
          {...form.register('maxOffers', { valueAsNumber: true })}
        />
      </Field>
      <Controller
        control={form.control}
        name="blockAfterAccept"
        render={({ field }) => (
          <Field
            orientation="horizontal"
            label="Stop students from applying once they accept an offer"
          >
            <Switch checked={field.value} onCheckedChange={field.onChange} />
          </Field>
        )}
      />
      <Controller
        control={form.control}
        name="allowUpgrade"
        render={({ field }) => (
          <Field orientation="horizontal" label="Let placed students still apply to a higher tier">
            <Switch checked={field.value} onCheckedChange={field.onChange} />
          </Field>
        )}
      />

      <fieldset className="flex flex-col gap-3">
        <legend className="type-title text-ink">CTC tiers</legend>
        <p className="type-body-dense text-ink-muted">
          Optional. Name each tier, like Dream, and its lowest CTC, from lowest to highest.
        </p>
        {tiers.fields.map((tier, i) => (
          <div
            key={tier.id}
            className="grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto]"
          >
            <Field label={`Tier ${i + 1} name`} error={errors.tiers?.[i]?.name?.message}>
              <Input {...form.register(`tiers.${i}.name`)} />
            </Field>
            <Field label="Lowest CTC (LPA)" error={errors.tiers?.[i]?.minLpa?.message}>
              <Input inputMode="decimal" {...form.register(`tiers.${i}.minLpa`)} />
            </Field>
            <Button
              type="button"
              variant="ghost"
              icon={Trash2Icon}
              aria-label={`Remove tier ${i + 1}`}
              className="sm:mt-7"
              onClick={() => tiers.remove(i)}
            >
              <span className="sm:sr-only">Remove</span>
            </Button>
          </div>
        ))}
        {tierError && (
          <p role="alert" className="type-body-dense text-danger">
            {tierError}
          </p>
        )}
        <Button
          type="button"
          variant="secondary"
          icon={PlusIcon}
          className="self-start"
          disabled={tiers.fields.length >= 10}
          onClick={() => tiers.append({ name: '', minLpa: '' })}
        >
          Add a tier
        </Button>
      </fieldset>

      <StepActions icon={ArrowRightIcon} skip={skip} moving={moving} saving={save.isPending} />
    </form>
  );
}

export function PolicyStep(props: StepProps) {
  const policy = usePolicy();
  if (policy.isPending) {
    return (
      <p role="status" className="flex items-center gap-2 type-body text-ink-muted">
        <Spinner /> Loading the policy…
      </p>
    );
  }
  if (policy.isError) return <FormAlert>{errorMessage(policy.error)}</FormAlert>;
  return <PolicyFormView policy={policy.data} {...props} />;
}
