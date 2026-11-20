'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input } from '@tnp/ui';
import { MailIcon } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useForgotPassword } from '../api';
import { applyServerError } from '../errors';
import { forgotFormSchema, type ForgotForm } from '../schemas';
import { FormAlert } from './form-alert';

export function ForgotPasswordFormView() {
  const forgot = useForgotPassword();
  const [alert, setAlert] = useState<string>();
  const form = useForm<ForgotForm>({
    resolver: zodResolver(forgotFormSchema),
    defaultValues: { email: '', institution: '' },
  });
  const { errors } = form.formState;

  if (forgot.isSuccess) {
    return (
      <FormAlert tone="success">
        If an account uses that email at that college, a reset link is on its way. It works for 30
        minutes. Check your spam folder if it does not arrive.
      </FormAlert>
    );
  }

  const onSubmit = form.handleSubmit(async ({ institution, email }) => {
    setAlert(undefined);
    try {
      await forgot.mutateAsync({ email, institution: institution || undefined });
    } catch (error) {
      setAlert(applyServerError(error, form.setError, ['email', 'institution']));
    }
  });

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-5">
      {alert && <FormAlert>{alert}</FormAlert>}
      <Field label="College code" error={errors.institution?.message}>
        <Input
          {...form.register('institution')}
          autoComplete="organization"
          autoCapitalize="none"
          spellCheck={false}
        />
      </Field>
      <Field label="Email" error={errors.email?.message}>
        <Input
          {...form.register('email')}
          type="email"
          autoComplete="email"
          spellCheck={false}
          inputMode="email"
        />
      </Field>
      <Button type="submit" icon={MailIcon} loading={form.formState.isSubmitting}>
        Send reset link
      </Button>
    </form>
  );
}
