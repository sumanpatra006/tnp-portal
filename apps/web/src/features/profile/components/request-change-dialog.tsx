'use client';

import { createChangeRequestSchema, GENDERS, type StudentProfileDto } from '@tnp/shared';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@tnp/ui';
import { SendIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { ApiError } from '@/lib/api';
import { useRequestChange } from '../api';
import { GENDER_LABEL } from '../labels';

const UNSET = 'unset';

/** Asks T&P to change verified fields; only the values the student edits are sent. */
export function RequestChangeDialog({ profile }: { profile: StudentProfileDto }) {
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string>();
  const request = useRequestChange();
  const pending = profile.changeRequests.find((c) => c.status === 'PENDING');
  const [gender, setGender] = useState<string>(profile.gender ?? UNSET);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => {
      const value = form.get(name);
      return typeof value === 'string' ? value.trim() : '';
    };
    const changes: Record<string, unknown> = {};
    const compare = (field: string, next: unknown, current: unknown) => {
      if (next !== current) changes[field] = next;
    };
    compare('gender', gender === UNSET ? null : gender, profile.gender);
    compare('dateOfBirth', text('dateOfBirth') || null, profile.dateOfBirth);
    compare('cgpa', text('cgpa') === '' ? null : Number(text('cgpa')), profile.cgpa);
    compare('activeBacklogs', Number(text('activeBacklogs')), profile.activeBacklogs);
    compare('totalBacklogs', Number(text('totalBacklogs')), profile.totalBacklogs);
    compare('gapYears', Number(text('gapYears')), profile.gapYears);

    const parsed = createChangeRequestSchema.safeParse({ changes, reason: text('reason') });
    if (!parsed.success) {
      return setProblem(
        Object.keys(changes).length === 0
          ? 'Change at least one value.'
          : (parsed.error.issues[0]?.message ?? 'Check the values.'),
      );
    }
    setProblem(undefined);
    request.mutate(parsed.data, {
      onSuccess: () => setOpen(false),
      onError: (error) =>
        setProblem(error instanceof ApiError ? error.message : errorMessage(error)),
    });
  };

  if (pending) {
    return (
      <p className="type-body-dense text-ink-muted">
        Your change request is waiting for T&P review.
      </p>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="self-start">
          Request change
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request a change</DialogTitle>
          <DialogDescription>
            These details are verified. Change the values that are wrong and say why; T&P checks
            your profile again after approving.
          </DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Gender">
              <Select value={gender} onValueChange={setGender}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={UNSET}>Not given</SelectItem>
                  {GENDERS.map((g) => (
                    <SelectItem key={g} value={g}>
                      {GENDER_LABEL[g]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Date of birth">
              <Input name="dateOfBirth" type="date" defaultValue={profile.dateOfBirth ?? ''} />
            </Field>
            <Field label="CGPA">
              <Input
                name="cgpa"
                inputMode="decimal"
                defaultValue={profile.cgpa?.toFixed(2) ?? ''}
              />
            </Field>
            <Field label="Gap years">
              <Input name="gapYears" inputMode="numeric" defaultValue={profile.gapYears} />
            </Field>
            <Field label="Active backlogs">
              <Input
                name="activeBacklogs"
                inputMode="numeric"
                defaultValue={profile.activeBacklogs}
              />
            </Field>
            <Field label="Total backlogs">
              <Input
                name="totalBacklogs"
                inputMode="numeric"
                defaultValue={profile.totalBacklogs}
              />
            </Field>
          </div>
          <Field
            label="Why should it change?"
            hint="For example: revaluation result for semester 6."
          >
            <Textarea name="reason" rows={3} />
          </Field>
          {problem && <FormAlert>{problem}</FormAlert>}
          <DialogFooter>
            <Button type="submit" variant="secondary" icon={SendIcon} loading={request.isPending}>
              Send request
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
