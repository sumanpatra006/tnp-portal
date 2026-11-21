'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { institutionNameSchema, type InstitutionSettings } from '@tnp/shared';
import { Field, Input } from '@tnp/ui';
import { ArrowRightIcon } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useUpdateInstitution } from '../../api';
import { StepActions, type StepProps } from '../step-actions';

const schema = z.object({ name: institutionNameSchema });

// shortcut: the logo upload joins this step once secure file uploads (#44) exist.
export function BrandingStep({
  institution,
  next,
  moving,
}: StepProps & {
  institution: InstitutionSettings;
}) {
  const update = useUpdateInstitution();
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: institution.name },
  });

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) =>
        void form.handleSubmit(async ({ name }) => {
          if (name !== institution.name) await update.mutateAsync({ name });
          await next();
        })(event)
      }
    >
      <p className="max-w-measure type-body text-ink-muted">
        This is the name students, staff and recruiters see across the portal.
      </p>
      <Field label="College name" error={form.formState.errors.name?.message}>
        <Input {...form.register('name')} autoComplete="organization" />
      </Field>
      <StepActions icon={ArrowRightIcon} moving={moving} saving={update.isPending} />
    </form>
  );
}
