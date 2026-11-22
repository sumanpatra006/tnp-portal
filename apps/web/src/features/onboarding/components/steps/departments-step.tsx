'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { createDepartmentSchema, type CreateDepartmentInput } from '@tnp/shared';
import { Button, Field, Input, Spinner } from '@tnp/ui';
import { ArrowRightIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import type { Department } from '@tnp/shared';
import { useForm } from 'react-hook-form';
import { FormAlert } from '@/features/auth/components/form-alert';
import { applyServerError, errorMessage } from '@/features/auth/errors';
import { ApiError } from '@/lib/api';
import { useCreateDepartment, useDepartments, useUpdateDepartment } from '../../api';
import { StepActions, type StepProps } from '../step-actions';

/** The degree a department awards, saved when the field loses focus. */
function DegreeField({ department }: { department: Department }) {
  const update = useUpdateDepartment();
  const [value, setValue] = useState(department.degreeName ?? '');
  return (
    <Field
      label={<span className="sr-only">Degree awarded by {department.code}</span>}
      error={update.isError ? errorMessage(update.error) : undefined}
      className="w-full sm:max-w-sm"
    >
      <Input
        value={value}
        placeholder="Degree, like B.Tech in Computer Science"
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => {
          if (value.trim() !== (department.degreeName ?? ''))
            update.mutate({ id: department.id, degreeName: value.trim() || null });
        }}
      />
    </Field>
  );
}

export function DepartmentsStep({ next, moving }: StepProps) {
  const departments = useDepartments();
  const create = useCreateDepartment();
  const update = useUpdateDepartment();
  const [alert, setAlert] = useState<string>();
  const form = useForm<CreateDepartmentInput>({
    resolver: zodResolver(createDepartmentSchema),
    defaultValues: { code: '', name: '', degreeName: '' },
  });
  const { errors } = form.formState;
  const active = departments.data?.filter((d) => d.isActive) ?? [];

  const add = form.handleSubmit(async (values) => {
    setAlert(undefined);
    // A department removed earlier keeps its code, so adding it again turns it back on.
    const removed = departments.data?.find((d) => !d.isActive && d.code === values.code);
    try {
      if (removed)
        await update.mutateAsync({
          id: removed.id,
          name: values.name,
          degreeName: values.degreeName ?? null,
          isActive: true,
        });
      else await create.mutateAsync(values);
      form.reset();
      form.setFocus('code');
    } catch (error) {
      if (error instanceof ApiError && error.code === 'CONFLICT') {
        form.setError('code', { message: 'A department already has this code.' });
      } else setAlert(applyServerError(error, form.setError, ['code', 'name', 'degreeName']));
    }
  });

  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-measure type-body text-ink-muted">
        Add every department that sends students to placements. The code is what the student list
        uses, like CSE or ECE. The degree is printed on students’ resumes.
      </p>

      <section aria-labelledby="department-list" className="flex flex-col gap-3">
        <h2 id="department-list" className="type-title text-ink">
          Your departments
        </h2>
        {departments.isPending ? (
          <p role="status" className="flex items-center gap-2 type-body text-ink-muted">
            <Spinner /> Loading departments…
          </p>
        ) : departments.isError ? (
          <FormAlert>{errorMessage(departments.error)}</FormAlert>
        ) : active.length === 0 ? (
          <p className="type-body text-ink-muted">None yet. Add the first one below.</p>
        ) : (
          <ul className="divide-y divide-line rounded-sheet border border-line">
            {active.map((d) => (
              <li
                key={d.id}
                className="flex min-h-12 flex-wrap items-center justify-between gap-3 px-3 py-2"
              >
                <span className="flex min-w-0 items-baseline gap-3">
                  <span className="w-24 shrink-0 font-mono type-body-dense text-ink">{d.code}</span>
                  <span className="truncate type-body-dense text-ink-muted">{d.name}</span>
                </span>
                <DegreeField department={d} />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove ${d.code}`}
                  disabled={update.isPending}
                  onClick={() => update.mutate({ id: d.id, isActive: false })}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form
        noValidate
        aria-label="Add a department"
        onSubmit={(event) => void add(event)}
        className="grid items-start gap-3 sm:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)_auto]"
      >
        {alert && (
          <div className="sm:col-span-4">
            <FormAlert>{alert}</FormAlert>
          </div>
        )}
        <Field label="Code" error={errors.code?.message}>
          <Input {...form.register('code')} autoCapitalize="characters" spellCheck={false} />
        </Field>
        <Field label="Name" error={errors.name?.message}>
          <Input {...form.register('name')} />
        </Field>
        <Field label="Degree awarded (optional)" error={errors.degreeName?.message}>
          <Input {...form.register('degreeName')} placeholder="B.Tech in …" />
        </Field>
        <Button
          type="submit"
          variant="secondary"
          icon={PlusIcon}
          loading={create.isPending}
          className="sm:mt-7"
        >
          Add
        </Button>
      </form>

      <StepActions
        icon={ArrowRightIcon}
        moving={moving}
        disabled={active.length === 0}
        onContinue={() => void next()}
        label={active.length === 0 ? 'Add a department to continue' : 'Continue'}
      />
    </div>
  );
}
