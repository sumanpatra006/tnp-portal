'use client';

import { CTC_BANDS } from '@tnp/shared/ctc';
import {
  Button,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@tnp/ui';
import { useId } from 'react';
import { DRIVE_TYPE_LABELS } from '../drive-types';
import type { FilterKey } from '../use-filters';

/** "Any" clears the filter: Radix selects cannot hold an empty value, so it has its own key. */
const ANY = 'any';

type Option = { value: string; label: string };

function FilterSelect({
  label,
  value,
  options,
  anyLabel,
  disabled,
  onChange,
}: {
  label: string;
  value: string | undefined;
  options: Option[];
  anyLabel: string;
  disabled?: boolean;
  onChange: (value: string | undefined) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value ?? ANY}
        disabled={disabled}
        onValueChange={(next) => onChange(next === ANY ? undefined : next)}
      >
        <SelectTrigger id={id} className="w-full sm:w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>{anyLabel}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

type FilterBarProps = {
  chosen: Partial<Record<FilterKey, string>>;
  batches: Option[];
  departments: Option[];
  any: boolean;
  setFilter: (key: FilterKey, value: string | undefined) => void;
  clear: () => void;
};

/** One row of filters above the figures; each one is written to the URL as it changes. */
export function FilterBar({ chosen, batches, departments, any, setFilter, clear }: FilterBarProps) {
  return (
    <section
      aria-label="Filters"
      className="flex flex-wrap items-end gap-3 rounded-sheet border border-line bg-surface-raised p-4"
    >
      <FilterSelect
        label="Batch"
        anyLabel="All batches"
        value={chosen.graduationYear}
        options={batches}
        disabled={batches.length === 0}
        onChange={(v) => setFilter('graduationYear', v)}
      />
      <FilterSelect
        label="Department"
        anyLabel="All departments"
        value={chosen.departmentId}
        options={departments}
        disabled={departments.length === 0}
        onChange={(v) => setFilter('departmentId', v)}
      />
      <FilterSelect
        label="Kind of drive"
        anyLabel="All kinds"
        value={chosen.driveType}
        options={Object.entries(DRIVE_TYPE_LABELS).map(([value, label]) => ({ value, label }))}
        onChange={(v) => setFilter('driveType', v)}
      />
      <FilterSelect
        label="CTC"
        anyLabel="Any CTC"
        value={chosen.ctcBand}
        options={CTC_BANDS.map((band) => ({ value: band.key, label: band.label }))}
        onChange={(v) => setFilter('ctcBand', v)}
      />
      {any && (
        <Button variant="ghost" size="sm" onClick={clear}>
          Clear filters
        </Button>
      )}
    </section>
  );
}
