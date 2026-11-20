'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input } from '@tnp/ui';
import { LogInIcon } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useLogin } from '../api';
import { applyServerError } from '../errors';
import { afterSignIn } from '../routes';
import { loginFormSchema, type LoginForm } from '../schemas';
import { saveChallenge } from '../two-factor-challenge';
import { FormAlert } from './form-alert';
import { PasswordField } from './password-field';

export function LoginFormView() {
  const router = useRouter();
  const next = useSearchParams().get('next');
  const login = useLogin();
  const [alert, setAlert] = useState<string>();
  const form = useForm<LoginForm>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: { email: '', password: '', institution: '' },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async ({ institution, ...values }) => {
    setAlert(undefined);
    try {
      const result = await login.mutateAsync({ ...values, institution: institution || undefined });
      if ('twoFactorRequired' in result) {
        saveChallenge(result.challengeId, next);
        router.push('/two-factor');
      } else {
        router.replace(afterSignIn(result.user, next));
      }
    } catch (error) {
      setAlert(applyServerError(error, form.setError, ['email', 'password', 'institution']));
    }
  });

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-5">
      {alert && <FormAlert>{alert}</FormAlert>}
      <Field
        label="College code"
        hint="Your T&P cell shares it. Leave it empty only if you run the platform."
        error={errors.institution?.message}
      >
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
          autoComplete="username"
          spellCheck={false}
          inputMode="email"
        />
      </Field>
      <Field label="Password" error={errors.password?.message}>
        <PasswordField {...form.register('password')} autoComplete="current-password" />
      </Field>
      <Button type="submit" icon={LogInIcon} loading={form.formState.isSubmitting}>
        Sign in
      </Button>
    </form>
  );
}
