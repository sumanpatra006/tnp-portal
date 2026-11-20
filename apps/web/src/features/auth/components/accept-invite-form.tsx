'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input, Skeleton } from '@tnp/ui';
import { CheckIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useAcceptInvite, useInviteDetails } from '../api';
import { applyServerError, errorMessage } from '../errors';
import { afterSignIn } from '../routes';
import { staffPasswordFormSchema, type NewPasswordForm } from '../schemas';
import { FormAlert } from './form-alert';
import { PasswordField } from './password-field';

export function AcceptInviteFormView({ token }: { token: string }) {
  const router = useRouter();
  const details = useInviteDetails(token);
  const accept = useAcceptInvite(token);
  const [alert, setAlert] = useState<string>();
  const form = useForm<NewPasswordForm>({
    resolver: zodResolver(staffPasswordFormSchema),
    defaultValues: { password: '' },
  });

  if (details.isPending) {
    return (
      <div className="flex flex-col gap-3" aria-busy>
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-11 w-full" />
      </div>
    );
  }
  if (details.isError) {
    return (
      <FormAlert>
        {errorMessage(details.error)} An administrator at your college can send a new invite.{' '}
        <Link href="/login" className="underline">
          Go to sign in
        </Link>
        .
      </FormAlert>
    );
  }

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setAlert(undefined);
    try {
      const user = await accept.mutateAsync(password);
      router.replace(afterSignIn(user));
    } catch (error) {
      setAlert(applyServerError(error, form.setError, ['password']));
    }
  });

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-5">
      <p className="type-body text-ink">
        You are joining <strong>{details.data.institutionName}</strong> as {details.data.name}.
      </p>
      {alert && <FormAlert>{alert}</FormAlert>}
      <Field label="Email">
        <Input value={details.data.email} readOnly autoComplete="username" />
      </Field>
      <Field
        label="Choose a password"
        hint="At least 12 characters. A short phrase works well."
        error={form.formState.errors.password?.message}
      >
        <PasswordField {...form.register('password')} autoComplete="new-password" />
      </Field>
      <Button type="submit" icon={CheckIcon} loading={form.formState.isSubmitting}>
        Set password and continue
      </Button>
    </form>
  );
}
