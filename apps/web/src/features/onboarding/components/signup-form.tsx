'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Checkbox, Field, Input } from '@tnp/ui';
import { ArrowRightIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { FormAlert } from '@/features/auth/components/form-alert';
import { PasswordField } from '@/features/auth/components/password-field';
import { applyServerError } from '@/features/auth/errors';
import { Turnstile } from '@/features/marketing/components/turnstile';
import { ApiError } from '@/lib/api';
import { useInstitutionSignup } from '../api';
import { signupFormSchema, type SignupForm } from '../schemas';

const FIELDS = ['collegeName', 'slug', 'adminName', 'email', 'password', 'consent'] as const;

const MESSAGES: Record<string, string> = {
  BOT_CHECK_FAILED:
    'The check that you are not a robot did not pass. Complete it again, then continue.',
  RATE_LIMITED: 'Several colleges were signed up from this network in the last hour. Try later.',
};

const link = 'text-ink underline decoration-warm-highlight decoration-2 underline-offset-[3px]';

export function SignupFormView({ collegeName, email }: { collegeName: string; email: string }) {
  const signup = useInstitutionSignup();
  const [alert, setAlert] = useState<string>();
  const [resetKey, setResetKey] = useState(0);
  const form = useForm<SignupForm>({
    resolver: zodResolver(signupFormSchema),
    defaultValues: {
      collegeName,
      slug: '',
      adminName: '',
      email,
      password: '',
      consent: false as never,
      turnstileToken: '',
    },
  });
  const { errors, isSubmitted } = form.formState;

  if (signup.isSuccess) {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert tone="success">
          Your college is set up. We sent a link to <strong>{form.getValues('email')}</strong>: open
          it to verify your address.
        </FormAlert>
        <p className="type-body text-ink-muted">
          Then sign in with the college code{' '}
          <strong className="font-semibold text-ink">{signup.data.institution.slug}</strong> and
          turn on two-factor sign-in.
        </p>
        <Button asChild variant="secondary" className="self-start">
          <Link href="/login">Go to sign in</Link>
        </Button>
      </div>
    );
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setAlert(undefined);
    try {
      await signup.mutateAsync({ ...values, consent: true });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'SLUG_TAKEN') {
        form.setError('slug', { message: 'Another college already uses this code.' });
      } else {
        setAlert(
          error instanceof ApiError && MESSAGES[error.code]
            ? MESSAGES[error.code]
            : applyServerError(error, form.setError, FIELDS),
        );
      }
      // A Turnstile token works once, so every failed send needs a new one.
      form.setValue('turnstileToken', '');
      setResetKey((key) => key + 1);
    }
  });

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-5">
      {alert && <FormAlert>{alert}</FormAlert>}
      <Field label="College name" error={errors.collegeName?.message}>
        {/* defaultValue also puts the handed-over text in the server HTML, before hydration. */}
        <Input
          {...form.register('collegeName')}
          defaultValue={collegeName}
          autoComplete="organization"
        />
      </Field>
      <Field
        label="College code"
        hint="Everyone at your college types it to sign in. Lowercase letters, digits and hyphens."
        error={errors.slug?.message}
      >
        <Input
          {...form.register('slug')}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
      </Field>
      <Field label="Your name" error={errors.adminName?.message}>
        <Input {...form.register('adminName')} autoComplete="name" />
      </Field>
      <Field label="Work email" error={errors.email?.message}>
        <Input
          {...form.register('email')}
          defaultValue={email}
          type="email"
          autoComplete="email"
          inputMode="email"
          spellCheck={false}
        />
      </Field>
      <Field
        label="Password"
        hint="At least 12 characters. A short phrase works well."
        error={errors.password?.message}
      >
        <PasswordField {...form.register('password')} autoComplete="new-password" />
      </Field>
      <Controller
        control={form.control}
        name="consent"
        render={({ field }) => (
          <Field
            orientation="horizontal"
            label={
              <>
                I agree to the{' '}
                <Link href="/legal/terms" className={link}>
                  terms
                </Link>{' '}
                and the{' '}
                <Link href="/legal/privacy" className={link}>
                  privacy policy
                </Link>
                .
              </>
            }
            error={errors.consent?.message}
          >
            <Checkbox
              name={field.name}
              checked={field.value === true}
              onCheckedChange={(checked) => field.onChange(checked === true)}
              onBlur={field.onBlur}
              ref={field.ref}
            />
          </Field>
        )}
      />
      <div className="flex flex-col gap-2">
        <Turnstile
          resetKey={resetKey}
          onToken={(token) =>
            form.setValue('turnstileToken', token, { shouldValidate: isSubmitted })
          }
        />
        {errors.turnstileToken && (
          <p role="alert" className="type-body-dense text-danger">
            {errors.turnstileToken.message}
          </p>
        )}
      </div>
      <Button type="submit" icon={ArrowRightIcon} loading={form.formState.isSubmitting}>
        Start free trial
      </Button>
    </form>
  );
}
