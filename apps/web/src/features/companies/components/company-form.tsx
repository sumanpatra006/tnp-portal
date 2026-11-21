'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { companyInputSchema, type CompanyDto, type CompanyInput } from '@tnp/shared';
import { Button, Field, Input, Textarea } from '@tnp/ui';
import { SaveIcon } from 'lucide-react';
import { useState } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { FormAlert } from '@/features/auth/components/form-alert';
import { applyServerError } from '@/features/auth/errors';
import { ApiError } from '@/lib/api';
import { useSaveCompany } from '../api';

const blankToNull = { setValueAs: (v: unknown) => (v === '' ? null : v) };

/** Adds a company, or edits one when `company` is given. */
export function CompanyForm({
  company,
  onSaved,
  onCancel,
}: {
  company?: CompanyDto;
  onSaved: (company: CompanyDto) => void;
  onCancel: () => void;
}) {
  const save = useSaveCompany();
  const [alert, setAlert] = useState<string>();
  const form = useForm<CompanyInput>({
    resolver: zodResolver(companyInputSchema) as Resolver<CompanyInput>,
    defaultValues: {
      name: company?.name ?? '',
      industry: company?.industry ?? '',
      website: company?.website ?? '',
      description: company?.description ?? '',
      notes: company?.notes ?? '',
    },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async (body) => {
    setAlert(undefined);
    try {
      onSaved(await save.mutateAsync({ id: company?.id, body }));
    } catch (error) {
      // A taken name belongs next to the name field, in the API's words.
      if (error instanceof ApiError && error.code === 'CONFLICT') {
        form.setError('name', { message: error.message });
        return;
      }
      setAlert(
        applyServerError(error, form.setError, [
          'name',
          'industry',
          'website',
          'description',
          'notes',
        ]),
      );
    }
  });

  return (
    <form
      noValidate
      aria-label={company ? `Edit ${company.name}` : 'Add a company'}
      onSubmit={(event) => void onSubmit(event)}
      className="flex flex-col gap-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Company name" error={errors.name?.message} className="sm:col-span-2">
          <Input autoComplete="organization" {...form.register('name')} />
        </Field>
        <Field label="Industry (optional)" error={errors.industry?.message}>
          <Input {...form.register('industry', blankToNull)} />
        </Field>
        <Field label="Website (optional)" error={errors.website?.message}>
          <Input type="url" placeholder="https://" {...form.register('website', blankToNull)} />
        </Field>
        <Field
          label="About the company (optional)"
          error={errors.description?.message}
          className="sm:col-span-2"
        >
          <Textarea rows={3} {...form.register('description', blankToNull)} />
        </Field>
        <Field
          label="Notes (optional)"
          hint="Only T&P staff see these."
          error={errors.notes?.message}
          className="sm:col-span-2"
        >
          <Textarea rows={4} {...form.register('notes', blankToNull)} />
        </Field>
      </div>
      {alert && <FormAlert>{alert}</FormAlert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" icon={SaveIcon} loading={save.isPending}>
          {company ? 'Save changes' : 'Add company'}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
