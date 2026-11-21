'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { createLeadSchema, LEAD_ROLES, type CreateLeadInput, type LeadRole } from '@tnp/shared';
import { Button } from '@tnp/ui/components/button';
import { Field } from '@tnp/ui/components/field';
import { Input } from '@tnp/ui/components/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@tnp/ui/components/select';
import { Textarea } from '@tnp/ui/components/textarea';
import { CalendarIcon } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { z } from 'zod';
import { FormAlert } from '@/features/auth/components/form-alert';
import { applyServerError } from '@/features/auth/errors';
import { ApiError } from '@/lib/api';
import { useCreateLead } from '../api';
import { Turnstile } from './turnstile';

const ROLE_LABELS: Record<LeadRole, string> = {
  TNP: 'T&P officer or staff',
  MANAGEMENT: 'Principal, director or dean',
  FACULTY: 'Faculty',
  OTHER: 'Other',
};

const MESSAGES: Record<string, string> = {
  BOT_CHECK_FAILED:
    'The check that you are not a robot did not pass. Complete it again, then send.',
  SUBMISSION_REJECTED: 'This request could not be accepted. Reload the page and try again.',
  RATE_LIMITED: 'You have sent several requests in the last hour. Try again later.',
};

const FIELDS = ['name', 'email', 'phone', 'collegeName', 'role', 'message'] as const;

type LeadForm = CreateLeadInput;

export function ContactForm() {
  const create = useCreateLead();
  const [alert, setAlert] = useState<string>();
  const [resetKey, setResetKey] = useState(0);
  const form = useForm<LeadForm, unknown, z.output<typeof createLeadSchema>>({
    resolver: zodResolver(createLeadSchema),
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      collegeName: '',
      message: '',
      source: 'contact',
      turnstileToken: '',
      website: '',
    },
  });
  const { errors, isSubmitted } = form.formState;

  if (create.isSuccess) {
    return (
      <FormAlert tone="success">
        Thank you. We have your request and will write to you to set up a demo.
      </FormAlert>
    );
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setAlert(undefined);
    try {
      await create.mutateAsync(values);
    } catch (error) {
      setAlert(
        error instanceof ApiError && MESSAGES[error.code]
          ? MESSAGES[error.code]
          : applyServerError(error, form.setError, FIELDS),
      );
      // A Turnstile token works once, so every failed send needs a new one.
      form.setValue('turnstileToken', '');
      setResetKey((key) => key + 1);
    }
  });

  return (
    <form
      noValidate
      aria-labelledby="contact-form-title"
      onSubmit={(event) => void onSubmit(event)}
      className="grid gap-6 sm:grid-cols-2"
    >
      {alert && (
        <div className="sm:col-span-2">
          <FormAlert>{alert}</FormAlert>
        </div>
      )}
      <Field label="Your name" error={errors.name?.message}>
        <Input {...form.register('name')} autoComplete="name" />
      </Field>
      <Field label="Work email" error={errors.email?.message}>
        <Input
          {...form.register('email')}
          type="email"
          autoComplete="email"
          inputMode="email"
          spellCheck={false}
        />
      </Field>
      <Field label="College name" error={errors.collegeName?.message}>
        <Input {...form.register('collegeName')} autoComplete="organization" />
      </Field>
      <Field label="Phone (optional)" error={errors.phone?.message}>
        <Input {...form.register('phone')} type="tel" autoComplete="tel" inputMode="tel" />
      </Field>
      {/* Field labels its direct child, so it sits inside the Controller, around the Select. */}
      <Controller
        control={form.control}
        name="role"
        render={({ field }) => (
          <Field label="Your role" error={errors.role?.message} className="sm:col-span-2">
            <Select name={field.name} value={field.value ?? ''} onValueChange={field.onChange}>
              <SelectTrigger onBlur={field.onBlur}>
                <SelectValue placeholder="Choose your role" />
              </SelectTrigger>
              <SelectContent>
                {LEAD_ROLES.map((role) => (
                  <SelectItem key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
      />
      <Field
        label="What would you like to see? (optional)"
        error={errors.message?.message}
        className="sm:col-span-2"
      >
        <Textarea {...form.register('message')} rows={4} />
      </Field>

      {/* Off-screen and out of the tab order: people never see it, simple bots fill it in. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="website">Leave this empty</label>
        <input {...form.register('website')} id="website" tabIndex={-1} autoComplete="off" />
      </div>

      <div className="flex flex-col gap-2 sm:col-span-2">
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

      <Button
        type="submit"
        icon={CalendarIcon}
        loading={form.formState.isSubmitting}
        className="sm:col-span-2 sm:justify-self-start"
      >
        Book a demo
      </Button>
    </form>
  );
}
