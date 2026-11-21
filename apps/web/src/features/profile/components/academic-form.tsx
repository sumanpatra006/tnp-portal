'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  academicRecordInputSchema,
  ACADEMIC_LEVELS,
  MAX_SEMESTER,
  type AcademicRecordInput,
  type StudentProfileDto,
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
} from '@tnp/ui';
import { SaveIcon } from 'lucide-react';
import { useState } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { FormAlert } from '@/features/auth/components/form-alert';
import { applyServerError } from '@/features/auth/errors';
import { useSaveItem } from '../api';
import { LEVEL_LABEL, resultName } from '../labels';

type Academic = StudentProfileDto['academics'][number];

export function AcademicForm({ record, onDone }: { record?: Academic; onDone: () => void }) {
  const save = useSaveItem('academics');
  const [alert, setAlert] = useState<string>();
  const form = useForm<AcademicRecordInput>({
    resolver: zodResolver(academicRecordInputSchema) as Resolver<AcademicRecordInput>,
    defaultValues: record
      ? { ...record, board: record.board ?? '' }
      : { level: 'UG_SEMESTER', semester: 1, scoreType: 'SGPA', board: '' },
  });
  const { errors } = form.formState;
  const level = form.watch('level');
  const semesterLevel = level === 'UG_SEMESTER';

  const onSubmit = form.handleSubmit(async (values) => {
    setAlert(undefined);
    try {
      await save.mutateAsync({
        id: record?.id,
        body: { ...values, board: values.board || null, documentId: record?.documentId ?? null },
      });
      onDone();
    } catch (error) {
      setAlert(
        applyServerError(error, form.setError, ['score', 'semester', 'scoreType', 'passingYear']),
      );
    }
  });

  return (
    <form
      noValidate
      onSubmit={(event) => void onSubmit(event)}
      className="flex flex-col gap-4 rounded-sheet border border-line bg-muted p-4"
      aria-label={record ? `Edit ${resultName(record)}` : 'Add a result'}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {/* Field labels its direct child, so the selects are driven by watch/setValue. */}
        <Field label="Result" error={errors.level?.message}>
          <Select
            value={level}
            onValueChange={(value) => {
              const ug = value === 'UG_SEMESTER';
              form.setValue('level', value as AcademicRecordInput['level']);
              form.setValue('scoreType', ug ? 'SGPA' : 'PERCENTAGE');
              form.setValue('semester', ug ? 1 : 0);
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ACADEMIC_LEVELS.map((l) => (
                <SelectItem key={l} value={l}>
                  {LEVEL_LABEL[l]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {semesterLevel ? (
          <Field label="Semester" error={errors.semester?.message}>
            <Select
              value={String(form.watch('semester'))}
              onValueChange={(v) => form.setValue('semester', Number(v))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: MAX_SEMESTER }, (_, i) => (
                  <SelectItem key={i + 1} value={String(i + 1)}>
                    Semester {i + 1}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        ) : (
          <Field label="Marks as" error={errors.scoreType?.message}>
            <Select
              value={form.watch('scoreType')}
              onValueChange={(v) =>
                form.setValue('scoreType', v as AcademicRecordInput['scoreType'])
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="PERCENTAGE">Percentage</SelectItem>
                <SelectItem value="CGPA">CGPA</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        )}
        <Field
          label={
            semesterLevel ? 'SGPA' : form.watch('scoreType') === 'CGPA' ? 'CGPA' : 'Percentage'
          }
          error={errors.score?.message}
        >
          <Input inputMode="decimal" {...form.register('score', { valueAsNumber: true })} />
        </Field>
        <Field label="Passing year" error={errors.passingYear?.message}>
          <Input inputMode="numeric" {...form.register('passingYear', { valueAsNumber: true })} />
        </Field>
        <Field
          label={semesterLevel ? 'University (optional)' : 'Board (optional)'}
          error={errors.board?.message}
          className="sm:col-span-2"
        >
          <Input {...form.register('board')} />
        </Field>
      </div>
      {alert && <FormAlert>{alert}</FormAlert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" icon={SaveIcon} loading={save.isPending}>
          Save result
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
