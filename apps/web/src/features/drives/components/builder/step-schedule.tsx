'use client';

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
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useFieldArray } from 'react-hook-form';
import { ROUND_TYPE_LABEL } from '../../labels';
import type { StepProps } from './step-basics';
import { emptyRound } from './values';

export function StepSchedule({ form, errors }: StepProps) {
  const { fields, append, remove, move } = useFieldArray({ control: form.control, name: 'rounds' });

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <section aria-labelledby="window-title" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="window-title" className="type-title text-ink">
            Registration window
          </h2>
          <p className="type-body text-ink-muted">
            Once published, registration opens and closes at these times by itself. Times are in
            this device’s time zone.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Opens" error={errors.opensAt}>
            <Input type="datetime-local" {...form.register('opensAt')} />
          </Field>
          <Field label="Closes" error={errors.closesAt}>
            <Input type="datetime-local" {...form.register('closesAt')} />
          </Field>
        </div>
      </section>

      <section aria-labelledby="rounds-title" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="rounds-title" className="type-title text-ink">
            Rounds
          </h2>
          <p className="type-body text-ink-muted">
            In the order students go through them. The last round is the final one. You can add
            dates later.
          </p>
        </div>
        {fields.length === 0 && <p className="type-body text-ink-muted">No rounds yet.</p>}
        <ol className="flex flex-col gap-3">
          {fields.map((field, i) => (
            <li
              key={field.id}
              className="flex flex-col gap-4 rounded-sheet border border-line bg-surface p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="type-label text-ink">
                  Round {i + 1}
                  {i === fields.length - 1 && fields.length > 1 && ' (final)'}
                </h3>
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={ArrowUpIcon}
                    disabled={i === 0}
                    onClick={() => move(i, i - 1)}
                    aria-label={`Move round ${i + 1} earlier`}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={ArrowDownIcon}
                    disabled={i === fields.length - 1}
                    onClick={() => move(i, i + 1)}
                    aria-label={`Move round ${i + 1} later`}
                  />
                  <Button
                    variant="destructive"
                    size="sm"
                    icon={Trash2Icon}
                    onClick={() => remove(i)}
                    aria-label={`Remove round ${i + 1}`}
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Name" error={errors[`rounds.${i}.name`]}>
                  <Input {...form.register(`rounds.${i}.name`)} />
                </Field>
                <Field label="Kind" error={errors[`rounds.${i}.type`]}>
                  <Select
                    value={form.watch(`rounds.${i}.type`)}
                    onValueChange={(v) => form.setValue(`rounds.${i}.type`, v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(ROUND_TYPE_LABEL).map(([v, label]) => (
                        <SelectItem key={v} value={v}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="When (optional)" error={errors[`rounds.${i}.scheduledAt`]}>
                  <Input type="datetime-local" {...form.register(`rounds.${i}.scheduledAt`)} />
                </Field>
                <Field label="Venue or link (optional)" error={errors[`rounds.${i}.venue`]}>
                  <Input {...form.register(`rounds.${i}.venue`)} />
                </Field>
              </div>
            </li>
          ))}
        </ol>
        <Button
          variant="ghost"
          icon={PlusIcon}
          className="self-start"
          onClick={() => append(emptyRound())}
        >
          Add a round
        </Button>
      </section>
    </div>
  );
}
