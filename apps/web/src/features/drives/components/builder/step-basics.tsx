'use client';

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@tnp/ui';
import { PlusIcon } from 'lucide-react';
import { useState } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { useCompanies } from '@/features/companies/api';
import { CompanyForm } from '@/features/companies/components/company-form';
import { DRIVE_MODE_LABEL, DRIVE_TYPE_LABEL } from '../../labels';
import type { BuilderValues } from './values';

export type StepProps = { form: UseFormReturn<BuilderValues>; errors: Record<string, string> };

export function StepBasics({ form, errors }: StepProps) {
  const companies = useCompanies({ limit: 100 });
  const [adding, setAdding] = useState(false);
  const { register, watch, setValue } = form;

  return (
    <section aria-labelledby="basics-title" className="flex max-w-3xl flex-col gap-4">
      <h2 id="basics-title" className="type-title text-ink">
        The company and the job
      </h2>
      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        {/* Field labels its direct child, so the select is driven by watch/setValue. */}
        <Field label="Company" error={errors.companyId}>
          <Select value={watch('companyId')} onValueChange={(v) => setValue('companyId', v)}>
            <SelectTrigger>
              <SelectValue placeholder={companies.isPending ? 'Loading…' : 'Choose a company'} />
            </SelectTrigger>
            <SelectContent>
              {(companies.data?.data ?? []).map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Button variant="ghost" icon={PlusIcon} onClick={() => setAdding(true)}>
          Add a company
        </Button>
      </div>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Add a company</DialogTitle>
            <DialogDescription>It is added to your company directory too.</DialogDescription>
          </DialogHeader>
          {adding && (
            <CompanyForm
              onSaved={(company) => {
                setValue('companyId', company.id);
                setAdding(false);
              }}
              onCancel={() => setAdding(false)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Field label="Drive title" error={errors.title}>
        <Input {...register('title')} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kind of drive" error={errors.type}>
          <Select value={watch('type')} onValueChange={(v) => setValue('type', v)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(DRIVE_TYPE_LABEL).map(([v, label]) => (
                <SelectItem key={v} value={v}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Where it happens" error={errors.mode}>
          <Select value={watch('mode')} onValueChange={(v) => setValue('mode', v)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(DRIVE_MODE_LABEL).map(([v, label]) => (
                <SelectItem key={v} value={v}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      <Field label="Job location (optional)" error={errors.location}>
        <Input {...register('location')} />
      </Field>
      <Field
        label="Job description"
        hint="Students read this before they apply. Needed to publish."
        error={errors.description}
      >
        <Textarea rows={8} {...register('description')} />
      </Field>
      <Field
        label="Online test link (optional)"
        hint="If the company runs its own test."
        error={errors.externalTestLink}
      >
        <Input type="url" placeholder="https://" {...register('externalTestLink')} />
      </Field>
    </section>
  );
}
