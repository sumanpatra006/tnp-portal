'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { inviteStaffSchema, type InviteStaffInput } from '@tnp/shared';
import {
  Button,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@tnp/ui';
import { CheckIcon, SendIcon } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { FormAlert } from '@/features/auth/components/form-alert';
import { applyServerError } from '@/features/auth/errors';
import { ApiError } from '@/lib/api';
import { useInviteStaff } from '../../api';
import { StepActions, type StepProps } from '../step-actions';

const ROLES = [
  { value: 'TNP_OFFICER', label: 'T&P officer: everything T&P, including offers and exports' },
  { value: 'TNP_STAFF', label: 'T&P staff: day-to-day drives and verification' },
] as const;

export function InviteStep({ next, moving }: StepProps) {
  const invite = useInviteStaff();
  const [sent, setSent] = useState<InviteStaffInput[]>([]);
  const [alert, setAlert] = useState<string>();
  const form = useForm<InviteStaffInput>({
    resolver: zodResolver(inviteStaffSchema),
    defaultValues: { email: '', name: '', role: 'TNP_STAFF' },
  });
  const { errors } = form.formState;

  const send = form.handleSubmit(async (values) => {
    setAlert(undefined);
    try {
      await invite.mutateAsync(values);
      setSent((list) => [...list, values]);
      form.reset({ email: '', name: '', role: values.role });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'CONFLICT') {
        form.setError('email', { message: 'Someone with this email already has an account here.' });
      } else setAlert(applyServerError(error, form.setError, ['email', 'name', 'role']));
    }
  });

  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-measure type-body text-ink-muted">
        Each person gets an email with a link to set their password. The link works for 7 days.
      </p>

      {sent.length > 0 && (
        <ul aria-label="Invited" className="flex flex-col gap-2">
          {sent.map((s) => (
            <li key={s.email} className="flex items-center gap-2 type-body-dense text-ink">
              <CheckIcon aria-hidden className="size-4 text-success" />
              {s.name} <span className="text-ink-muted">({s.email})</span>
            </li>
          ))}
        </ul>
      )}

      <form
        noValidate
        aria-label="Invite a staff member"
        onSubmit={(event) => void send(event)}
        className="flex flex-col gap-4"
      >
        {alert && <FormAlert>{alert}</FormAlert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" error={errors.name?.message}>
            <Input {...form.register('name')} autoComplete="off" />
          </Field>
          <Field label="Work email" error={errors.email?.message}>
            <Input
              {...form.register('email')}
              type="email"
              inputMode="email"
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
        </div>
        <Controller
          control={form.control}
          name="role"
          render={({ field }) => (
            <Field label="Role" error={errors.role?.message}>
              <Select name={field.name} value={field.value} onValueChange={field.onChange}>
                <SelectTrigger onBlur={field.onBlur}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((role) => (
                    <SelectItem key={role.value} value={role.value}>
                      {role.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
        />
        <Button
          type="submit"
          variant="secondary"
          icon={SendIcon}
          loading={invite.isPending}
          className="self-start"
        >
          Send invite
        </Button>
      </form>

      <StepActions
        icon={CheckIcon}
        moving={moving}
        label="Finish setup"
        onContinue={() => void next()}
      />
    </div>
  );
}
