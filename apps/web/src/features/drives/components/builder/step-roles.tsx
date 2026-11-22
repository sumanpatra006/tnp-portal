'use client';

import { lpaToPaise } from '@tnp/shared';
import { Button, Field, Input } from '@tnp/ui';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useEffect } from 'react';
import { useFieldArray } from 'react-hook-form';
import { formatInr, formatLpa } from '@/lib/money';
import type { StepProps } from './step-basics';
import { emptyRole } from './values';

/** The typed CTC as T&P will see it, e.g. "₹ 12.4 LPA (₹ 12,40,000 a year)". */
function ctcPreview(lpa: string) {
  const paise = lpa.trim() ? lpaToPaise(lpa) : null;
  return paise === null ? undefined : `${formatLpa(paise)} (${formatInr(paise)} a year)`;
}

export function StepRoles({ form, errors }: StepProps) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'roles' });
  const type = form.watch('type');
  const fullTime = type === 'FULL_TIME';
  const intern = type !== 'FULL_TIME';

  // A drive always has at least one role to fill in.
  useEffect(() => {
    if (fields.length === 0) append(emptyRole(), { shouldFocus: false });
  }, [fields.length, append]);

  return (
    <section aria-labelledby="roles-title" className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="roles-title" className="type-title text-ink">
          Roles and pay
        </h2>
        <p className="type-body text-ink-muted">
          {fullTime
            ? 'Every role needs its annual CTC to publish.'
            : 'Give the monthly stipend, and the CTC on conversion if the company has said it.'}
        </p>
      </div>
      <ul className="flex flex-col gap-3">
        {fields.map((field, i) => {
          const ctc = form.watch(`roles.${i}.ctcLpa`);
          return (
            <li
              key={field.id}
              className="flex flex-col gap-4 rounded-sheet border border-line bg-surface p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="type-label text-ink">Role {i + 1}</h3>
                {fields.length > 1 && (
                  <Button
                    variant="destructive"
                    size="sm"
                    icon={Trash2Icon}
                    onClick={() => remove(i)}
                  >
                    Remove<span className="sr-only"> role {i + 1}</span>
                  </Button>
                )}
              </div>
              <Field label="Role title" error={errors[`roles.${i}.title`]}>
                <Input {...form.register(`roles.${i}.title`)} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field
                  label={fullTime ? 'CTC (LPA)' : 'CTC on conversion (LPA, optional)'}
                  hint={ctcPreview(ctc)}
                  error={errors[`roles.${i}.ctcLpa`]}
                >
                  <Input inputMode="decimal" {...form.register(`roles.${i}.ctcLpa`)} />
                </Field>
                {intern && (
                  <Field label="Stipend (₹ a month)" error={errors[`roles.${i}.stipendRupees`]}>
                    <Input inputMode="numeric" {...form.register(`roles.${i}.stipendRupees`)} />
                  </Field>
                )}
                <Field label="Openings (optional)" error={errors[`roles.${i}.openings`]}>
                  <Input inputMode="numeric" {...form.register(`roles.${i}.openings`)} />
                </Field>
              </div>
            </li>
          );
        })}
      </ul>
      <Button
        variant="ghost"
        icon={PlusIcon}
        className="self-start"
        onClick={() => append(emptyRole())}
      >
        Add a role
      </Button>
    </section>
  );
}
