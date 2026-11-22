'use client';

import { Checkbox, Field, Input, Skeleton } from '@tnp/ui';
import { useId } from 'react';
import { errorMessage } from '@/features/auth/errors';
import { FormAlert } from '@/features/auth/components/form-alert';
import { useDepartments } from '@/features/onboarding/api';
import { GENDER_LABEL } from '@/features/profile/labels';
import { useEligibleCount } from '../../api';
import { REASON_LABEL } from '../../labels';
import type { StepProps } from './step-basics';
import type { NumberRule } from './values';

const NUMBER_FIELDS: { key: NumberRule; label: string; hint?: string }[] = [
  { key: 'minCgpa', label: 'Minimum CGPA' },
  { key: 'minTenthPct', label: 'Minimum 10th %' },
  { key: 'minTwelfthPct', label: 'Minimum 12th %', hint: 'For students who passed 12th.' },
  {
    key: 'minDiplomaPct',
    label: 'Minimum diploma %',
    hint: 'For lateral-entry students with a diploma.',
  },
  { key: 'maxActiveBacklogs', label: 'Most active backlogs allowed' },
  { key: 'maxTotalBacklogs', label: 'Most backlogs in total allowed' },
  { key: 'maxGapYears', label: 'Most gap years allowed' },
];

/** A group of checkboxes for a list rule; none ticked means everyone. */
function CheckGroup({
  legend,
  hint,
  options,
  value,
  onChange,
  error,
}: {
  legend: string;
  hint: string;
  options: [string, string][];
  value: string[];
  onChange: (next: string[]) => void;
  error?: string;
}) {
  const hintId = useId();
  return (
    <fieldset aria-describedby={hintId} className="flex flex-col gap-2">
      <legend className="type-label text-ink">{legend}</legend>
      <p id={hintId} className="type-body-dense text-ink-muted">
        {hint}
      </p>
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        {options.map(([v, label]) => (
          <Field key={v} label={label} orientation="horizontal" className="min-h-11">
            <Checkbox
              checked={value.includes(v)}
              onCheckedChange={(on) =>
                onChange(on === true ? [...value, v] : value.filter((x) => x !== v))
              }
            />
          </Field>
        ))}
      </div>
      {error && <p className="type-body-dense text-danger">{error}</p>}
    </fieldset>
  );
}

/** "N of M verified students are eligible", refreshed after each save. */
function EligibleCounter({ driveId, saving }: { driveId: string; saving: boolean }) {
  const count = useEligibleCount(driveId);
  const busy = saving || count.isFetching;
  return (
    <aside
      aria-labelledby="eligible-title"
      className="flex flex-col gap-3 rounded-sheet border border-line bg-muted p-4 lg:sticky lg:top-20"
    >
      <h3 id="eligible-title" className="type-label text-ink">
        Who qualifies now
      </h3>
      {count.isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : count.isError ? (
        <FormAlert>{errorMessage(count.error)}</FormAlert>
      ) : (
        <div role="status" aria-live="polite" aria-busy={busy} className="flex flex-col gap-3">
          <p className="type-body text-ink">
            <span className="type-title tabular-nums">{count.data.eligible}</span> of{' '}
            <span className="tabular-nums">{count.data.total}</span> verified students are eligible
            {busy && <span className="text-ink-muted"> (updating…)</span>}
          </p>
          {count.data.reasons.length > 0 && (
            <div className="flex flex-col gap-1">
              <p className="type-body-dense text-ink-muted">
                Most common reasons students miss out:
              </p>
              <ul className="flex flex-col gap-1 type-body-dense">
                {count.data.reasons.slice(0, 5).map((r) => (
                  <li key={r.code} className="flex justify-between gap-3">
                    <span className="text-ink">{REASON_LABEL[r.code]}</span>
                    <span className="text-ink tabular-nums">{r.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="type-body-dense text-ink-muted">
            Only verified profiles count. Students also need to be verified to apply.
          </p>
        </div>
      )}
    </aside>
  );
}

export function StepEligibility({
  form,
  errors,
  driveId,
  saving,
}: StepProps & { driveId: string; saving: boolean }) {
  const departments = useDepartments();
  const rules = form.watch('rules');
  const thisYear = new Date().getFullYear();
  const years = [
    ...new Set([
      ...Array.from({ length: 6 }, (_, i) => String(thisYear - 1 + i)),
      ...rules.graduationYears,
    ]),
  ].sort();

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <section aria-labelledby="rules-title" className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <h2 id="rules-title" className="type-title text-ink">
            Who can apply
          </h2>
          <p className="type-body text-ink-muted">
            Leave a field empty for no limit. Students see exactly which rule they miss.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {NUMBER_FIELDS.map(({ key, label, hint }) => (
            <Field key={key} label={label} hint={hint} error={errors[`rules.${key}`]}>
              <Input inputMode="decimal" {...form.register(`rules.${key}`)} />
            </Field>
          ))}
        </div>
        <CheckGroup
          legend="Departments"
          hint="None ticked means every department."
          options={(departments.data ?? [])
            .filter((d) => d.isActive || rules.allowedDepartmentIds.includes(d.id))
            .map((d) => [d.id, `${d.code}, ${d.name}`])}
          value={rules.allowedDepartmentIds}
          onChange={(v) => form.setValue('rules.allowedDepartmentIds', v)}
          error={errors['rules.allowedDepartmentIds']}
        />
        <CheckGroup
          legend="Batch (year of graduation)"
          hint="None ticked means every batch."
          options={years.map((y) => [y, y])}
          value={rules.graduationYears}
          onChange={(v) => form.setValue('rules.graduationYears', v)}
          error={errors['rules.graduationYears']}
        />
        <CheckGroup
          legend="Gender"
          hint="None ticked means everyone. Use only when the company requires it."
          options={Object.entries(GENDER_LABEL)}
          value={rules.genders}
          onChange={(v) => form.setValue('rules.genders', v)}
          error={errors['rules.genders']}
        />
      </section>
      <EligibleCounter driveId={driveId} saving={saving} />
    </div>
  );
}
