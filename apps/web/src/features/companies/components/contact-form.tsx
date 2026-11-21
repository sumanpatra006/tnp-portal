'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { contactInputSchema, type CompanyContactDto, type ContactInput } from '@tnp/shared';
import { Button, Checkbox, Field, Input, Label } from '@tnp/ui';
import { SaveIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { FormAlert } from '@/features/auth/components/form-alert';
import { applyServerError } from '@/features/auth/errors';
import { useSaveContact } from '../api';

const blankToNull = { setValueAs: (v: unknown) => (v === '' ? null : v) };

export function ContactForm({
  companyId,
  contact,
  onDone,
}: {
  companyId: string;
  contact?: CompanyContactDto;
  onDone: () => void;
}) {
  const save = useSaveContact();
  const primaryId = useId();
  const [alert, setAlert] = useState<string>();
  const form = useForm<ContactInput>({
    resolver: zodResolver(contactInputSchema) as Resolver<ContactInput>,
    defaultValues: {
      name: contact?.name ?? '',
      designation: contact?.designation ?? '',
      email: contact?.email ?? '',
      phone: contact?.phone ?? '',
      isPrimary: contact?.isPrimary ?? false,
    },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async (body) => {
    setAlert(undefined);
    try {
      await save.mutateAsync({ companyId, id: contact?.id, body });
      onDone();
    } catch (error) {
      setAlert(applyServerError(error, form.setError, ['name', 'designation', 'email', 'phone']));
    }
  });

  return (
    <form
      noValidate
      aria-label={contact ? `Edit ${contact.name}` : 'Add a contact'}
      onSubmit={(event) => void onSubmit(event)}
      className="flex flex-col gap-4 rounded-sheet border border-line bg-muted p-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={errors.name?.message}>
          <Input autoComplete="off" {...form.register('name')} />
        </Field>
        <Field label="Designation (optional)" error={errors.designation?.message}>
          <Input {...form.register('designation', blankToNull)} />
        </Field>
        <Field label="Email" error={errors.email?.message}>
          <Input type="email" autoComplete="off" {...form.register('email')} />
        </Field>
        <Field label="Phone (optional)" error={errors.phone?.message}>
          <Input type="tel" autoComplete="off" {...form.register('phone', blankToNull)} />
        </Field>
      </div>
      <div className="flex min-h-11 items-center gap-3">
        <Checkbox
          id={primaryId}
          checked={form.watch('isPrimary')}
          onCheckedChange={(checked) => form.setValue('isPrimary', checked === true)}
        />
        <Label htmlFor={primaryId}>Primary contact, the one T&P writes to first</Label>
      </div>
      {alert && <FormAlert>{alert}</FormAlert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" icon={SaveIcon} loading={save.isPending}>
          Save contact
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
