'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field } from '@tnp/ui';
import { KeyRoundIcon } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useResetPassword } from '../api';
import { applyServerError } from '../errors';
import { newPasswordFormSchema, PASSWORD_HINT, type NewPasswordForm } from '../schemas';
import { FormAlert } from './form-alert';
import { PasswordField } from './password-field';

export function ResetPasswordFormView() {
  const token = useSearchParams().get('token') ?? '';
  const reset = useResetPassword();
  const [alert, setAlert] = useState<string>();
  const form = useForm<NewPasswordForm>({
    resolver: zodResolver(newPasswordFormSchema),
    defaultValues: { password: '' },
  });

  if (!token) {
    return (
      <FormAlert>
        This link is incomplete. Open the link from the email again, or{' '}
        <Link href="/forgot-password" className="underline">
          ask for a new one
        </Link>
        .
      </FormAlert>
    );
  }
  if (reset.isSuccess) {
    return (
      <FormAlert tone="success">
        Your password is changed and every device was signed out.{' '}
        <Link href="/login" className="underline">
          Sign in
        </Link>{' '}
        with the new password.
      </FormAlert>
    );
  }

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setAlert(undefined);
    try {
      await reset.mutateAsync({ token, password });
    } catch (error) {
      setAlert(applyServerError(error, form.setError, ['password']));
    }
  });

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-5">
      {alert && <FormAlert>{alert}</FormAlert>}
      <Field
        label="New password"
        hint={PASSWORD_HINT}
        error={form.formState.errors.password?.message}
      >
        <PasswordField {...form.register('password')} autoComplete="new-password" />
      </Field>
      <Button type="submit" icon={KeyRoundIcon} loading={form.formState.isSubmitting}>
        Change password
      </Button>
    </form>
  );
}
