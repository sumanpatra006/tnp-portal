'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  ACTIVITY_KINDS,
  activityInputSchema,
  certificationInputSchema,
  EXP_TYPES,
  experienceInputSchema,
  projectInputSchema,
  type ActivityInput,
  type CertificationInput,
  type ExperienceInput,
  type ProjectInput,
} from '@tnp/shared';
import {
  Button,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@tnp/ui';
import { SaveIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  useForm,
  type DefaultValues,
  type FieldValues,
  type Path,
  type Resolver,
  type UseFormReturn,
} from 'react-hook-form';
import type { z } from 'zod';
import { FormAlert } from '@/features/auth/components/form-alert';
import { applyServerError } from '@/features/auth/errors';
import { useSaveItem, type Collection } from '../api';
import { ACTIVITY_LABEL, EXP_LABEL } from '../labels';

type ItemsCollection = Exclude<Collection, 'academics'>;
type FormProps<T> = { item?: T & { id: string }; onDone: () => void };

/** "a, b, c" ↔ ["a", "b", "c"] for list fields typed as one line. */
const listField = {
  setValueAs: (v: unknown) =>
    Array.isArray(v)
      ? (v as string[])
      : (typeof v === 'string' ? v : '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
};
const blankToNull = { setValueAs: (v: unknown) => (v === '' ? null : v) };

/** Shared save logic for one item form. */
function useItemForm<T extends FieldValues>(
  collection: ItemsCollection,
  schema: z.ZodType,
  item: (T & { id: string }) | undefined,
  defaults: DefaultValues<T>,
  onDone: () => void,
) {
  const save = useSaveItem(collection);
  const [alert, setAlert] = useState<string>();
  const form = useForm<T>({
    resolver: zodResolver(schema as never) as unknown as Resolver<T>,
    defaultValues: (item ?? defaults) as DefaultValues<T>,
  });
  const submit = form.handleSubmit(async (values) => {
    setAlert(undefined);
    try {
      await save.mutateAsync({ id: item?.id, body: values as never });
      onDone();
    } catch (error) {
      setAlert(applyServerError(error, form.setError, Object.keys(defaults) as Path<T>[]));
    }
  });
  return { form, alert, saving: save.isPending, submit };
}

function FormShell({
  label,
  onSubmit,
  alert,
  saving,
  onDone,
  children,
}: {
  label: string;
  onSubmit: () => void;
  alert?: string;
  saving: boolean;
  onDone: () => void;
  children: ReactNode;
}) {
  return (
    <form
      noValidate
      aria-label={label}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className="flex flex-col gap-4 rounded-sheet border border-line bg-muted p-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
      {alert && <FormAlert>{alert}</FormAlert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" icon={SaveIcon} loading={saving}>
          Save
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

const err = <T extends FieldValues>(form: UseFormReturn<T>, name: Path<T>) =>
  form.formState.errors[name]?.message as string | undefined;

export function ExperienceForm({ item, onDone }: FormProps<ExperienceInput>) {
  const { form, alert, saving, submit } = useItemForm<ExperienceInput>(
    'experiences',
    experienceInputSchema,
    item,
    { type: 'INTERNSHIP', title: '', organisation: '', startDate: '', technologies: [] },
    onDone,
  );
  return (
    <FormShell
      label={item ? `Edit ${item.title}` : 'Add experience'}
      onSubmit={() => void submit()}
      {...{ alert, saving, onDone }}
    >
      <Field label="Kind" error={err(form, 'type')}>
        {/* Field labels its direct child, so the select is driven by watch/setValue. */}
        <Select
          value={form.watch('type')}
          onValueChange={(v) => form.setValue('type', v as ExperienceInput['type'])}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {EXP_TYPES.map((t) => (
              <SelectItem key={t} value={t}>
                {EXP_LABEL[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Role" error={err(form, 'title')}>
        <Input {...form.register('title')} />
      </Field>
      <Field label="Organisation" error={err(form, 'organisation')}>
        <Input {...form.register('organisation')} autoComplete="organization" />
      </Field>
      <Field label="Location (optional)" hint="City, or Remote." error={err(form, 'location')}>
        <Input {...form.register('location', blankToNull)} />
      </Field>
      <Field label="Started" error={err(form, 'startDate')}>
        <Input type="date" {...form.register('startDate')} />
      </Field>
      <Field label="Ended" hint="Leave empty if it is ongoing." error={err(form, 'endDate')}>
        <Input type="date" {...form.register('endDate', blankToNull)} />
      </Field>
      <Field
        label="What you did (optional)"
        hint="One point per line. Each line becomes a bullet on your resume."
        error={err(form, 'description')}
        className="sm:col-span-2"
      >
        <Textarea rows={4} {...form.register('description', blankToNull)} />
      </Field>
      <Field
        label="Technologies (optional)"
        hint="Separate with commas."
        error={err(form, 'technologies')}
        className="sm:col-span-2"
      >
        <Input {...form.register('technologies', listField)} />
      </Field>
    </FormShell>
  );
}

export function ProjectForm({ item, onDone }: FormProps<ProjectInput>) {
  const { form, alert, saving, submit } = useItemForm<ProjectInput>(
    'projects',
    projectInputSchema,
    item,
    { title: '', techStack: [] },
    onDone,
  );
  return (
    <FormShell
      label={item ? `Edit ${item.title}` : 'Add a project'}
      onSubmit={() => void submit()}
      {...{ alert, saving, onDone }}
    >
      <Field label="Project name" error={err(form, 'title')} className="sm:col-span-2">
        <Input {...form.register('title')} />
      </Field>
      <Field
        label="What it does (optional)"
        hint="One point per line. Each line becomes a bullet on your resume."
        error={err(form, 'description')}
        className="sm:col-span-2"
      >
        <Textarea rows={4} {...form.register('description', blankToNull)} />
      </Field>
      <Field
        label="Built with (optional)"
        hint="Separate with commas."
        error={err(form, 'techStack')}
        className="sm:col-span-2"
      >
        <Input {...form.register('techStack', listField)} />
      </Field>
      <Field label="Code link (optional)" error={err(form, 'repoUrl')}>
        <Input type="url" inputMode="url" {...form.register('repoUrl', blankToNull)} />
      </Field>
      <Field label="Live link (optional)" error={err(form, 'liveUrl')}>
        <Input type="url" inputMode="url" {...form.register('liveUrl', blankToNull)} />
      </Field>
    </FormShell>
  );
}

export function ActivityForm({ item, onDone }: FormProps<ActivityInput>) {
  const { form, alert, saving, submit } = useItemForm<ActivityInput>(
    'activities',
    activityInputSchema,
    item,
    { kind: 'POSITION_OF_RESPONSIBILITY', title: '' },
    onDone,
  );
  return (
    <FormShell
      label={item ? `Edit ${item.title}` : 'Add an activity'}
      onSubmit={() => void submit()}
      {...{ alert, saving, onDone }}
    >
      <Field label="Kind" error={err(form, 'kind')}>
        {/* Field labels its direct child, so the select is driven by watch/setValue. */}
        <Select
          value={form.watch('kind')}
          onValueChange={(v) => form.setValue('kind', v as ActivityInput['kind'])}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ACTIVITY_KINDS.map((k) => (
              <SelectItem key={k} value={k}>
                {ACTIVITY_LABEL[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field
        label="Role or title"
        hint="Like Secretary, or First prize."
        error={err(form, 'title')}
      >
        <Input {...form.register('title')} />
      </Field>
      <Field
        label="Club, event or organisation (optional)"
        error={err(form, 'organisation')}
        className="sm:col-span-2"
      >
        <Input {...form.register('organisation', blankToNull)} />
      </Field>
      <Field label="Started (optional)" error={err(form, 'startDate')}>
        <Input type="date" {...form.register('startDate', blankToNull)} />
      </Field>
      <Field
        label="Ended (optional)"
        hint="Leave empty if it is ongoing."
        error={err(form, 'endDate')}
      >
        <Input type="date" {...form.register('endDate', blankToNull)} />
      </Field>
      <Field
        label="What you did (optional)"
        hint="One point per line. Each line becomes a bullet on your resume."
        error={err(form, 'description')}
        className="sm:col-span-2"
      >
        <Textarea rows={4} {...form.register('description', blankToNull)} />
      </Field>
    </FormShell>
  );
}

export function CertificationForm({ item, onDone }: FormProps<CertificationInput>) {
  const { form, alert, saving, submit } = useItemForm<CertificationInput>(
    'certifications',
    certificationInputSchema,
    item,
    { name: '', issuer: '' },
    onDone,
  );
  return (
    <FormShell
      label={item ? `Edit ${item.name}` : 'Add a certification'}
      onSubmit={() => void submit()}
      {...{ alert, saving, onDone }}
    >
      <Field label="Certification" error={err(form, 'name')}>
        <Input {...form.register('name')} />
      </Field>
      <Field label="Issued by" error={err(form, 'issuer')}>
        <Input {...form.register('issuer')} />
      </Field>
      <Field label="Issued on (optional)" error={err(form, 'issuedAt')}>
        <Input type="date" {...form.register('issuedAt', blankToNull)} />
      </Field>
      <Field label="Credential link (optional)" error={err(form, 'credentialUrl')}>
        <Input type="url" inputMode="url" {...form.register('credentialUrl', blankToNull)} />
      </Field>
    </FormShell>
  );
}
