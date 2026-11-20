'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Checkbox, Field, Input } from '@tnp/ui';
import { UserPlusIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useRegisterStudent } from '../api';
import { applyServerError } from '../errors';
import { afterSignIn } from '../routes';
import { registerFormSchema, type RegisterForm } from '../schemas';
import { FormAlert } from './form-alert';
import { PasswordField } from './password-field';

const FIELDS = ['institution', 'regNo', 'email', 'password', 'consent'] as const;

export function RegisterFormView() {
  const router = useRouter();
  const register = useRegisterStudent();
  const [alert, setAlert] = useState<string>();
  const form = useForm<RegisterForm>({
    resolver: zodResolver(registerFormSchema),
    defaultValues: { institution: '', regNo: '', email: '', password: '', consent: false as never },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setAlert(undefined);
    try {
      const user = await register.mutateAsync({ ...values, consent: true });
      router.replace(afterSignIn(user));
    } catch (error) {
      setAlert(applyServerError(error, form.setError, FIELDS));
    }
  });

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-5">
      {alert && <FormAlert>{alert}</FormAlert>}
      <Field
        label="College code"
        hint="Your T&P cell shares it."
        error={errors.institution?.message}
      >
        <Input
          {...form.register('institution')}
          autoComplete="organization"
          autoCapitalize="none"
          spellCheck={false}
        />
      </Field>
      <Field
        label="Registration number"
        hint="Exactly as on your college ID card."
        error={errors.regNo?.message}
      >
        <Input {...form.register('regNo')} autoCapitalize="characters" spellCheck={false} />
      </Field>
      <Field
        label="College email"
        hint="The address your college has on record."
        error={errors.email?.message}
      >
        <Input
          {...form.register('email')}
          type="email"
          autoComplete="email"
          spellCheck={false}
          inputMode="email"
        />
      </Field>
      <Field
        label="Password"
        hint="At least 8 characters. A short phrase works well."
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
            label="I agree that my college’s T&P cell and the companies I apply to may use my profile for placements."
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
      <Button type="submit" icon={UserPlusIcon} loading={form.formState.isSubmitting}>
        Create account
      </Button>
    </form>
  );
}
