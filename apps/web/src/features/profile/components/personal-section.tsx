'use client';

import type { StudentProfileDto } from '@tnp/shared';
import {
  ArchAvatar,
  Button,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@tnp/ui';
import { ImageUpIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { useFileUrl, useUpdateProfile, uploadFile } from '../api';
import type { Autosave } from '../hooks';
import { formatDay, GENDER_LABEL, GENDER_OPTIONS, SECTION } from '../labels';
import { AutoInput, parse } from './auto-field';
import dynamic from 'next/dynamic';

// Only verified profiles show it.
const RequestChangeDialog = dynamic(() =>
  import('./request-change-dialog').then((m) => m.RequestChangeDialog),
);
import { Section } from './section';

function Photo({ profile }: { profile: StudentProfileDto }) {
  const inputId = useId();
  const url = useFileUrl(profile.photoKey);
  const update = useUpdateProfile();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setProblem(undefined);
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      return setProblem('Choose a JPG or PNG photo.');
    }
    if (file.size > 5 * 1024 * 1024) return setProblem('The photo is larger than 5 MB.');
    setBusy(true);
    try {
      await update.mutateAsync({ photoKey: await uploadFile(file, 'PROFILE_PHOTO') });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'The photo could not be uploaded.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div id={SECTION.photo} className="flex scroll-mt-24 flex-col gap-3">
      <div className="flex items-center gap-4">
        <ArchAvatar name={profile.name} src={url.data} size={96} />
        <div className="flex flex-col gap-1">
          <Button asChild variant="secondary" size="sm" className="self-start">
            <label
              htmlFor={inputId}
              className="cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
            >
              <ImageUpIcon aria-hidden />
              {busy ? 'Uploading…' : profile.photoKey ? 'Change photo' : 'Add photo'}
              <input
                id={inputId}
                type="file"
                accept="image/jpeg,image/png"
                className="sr-only"
                disabled={busy}
                onChange={(event) => void choose(event.target.files?.[0])}
              />
            </label>
          </Button>
          <p className="type-body-dense text-ink-muted">
            A clear, recent photo of your face. JPG or PNG, at most 5 MB.
          </p>
        </div>
      </div>
      {problem && <FormAlert>{problem}</FormAlert>}
    </div>
  );
}

/** A verified value: shown, not editable. */
function Locked({ label, value }: { label: string; value: string }) {
  return (
    <Field label={label}>
      <Input locked value={value} />
    </Field>
  );
}

export function PersonalSection({
  profile,
  autosave,
}: {
  profile: StudentProfileDto;
  autosave: Autosave;
}) {
  const locked = profile.verificationStatus === 'VERIFIED';
  const count = (field: 'activeBacklogs' | 'totalBacklogs' | 'gapYears', label: string) =>
    locked ? (
      <Locked label={label} value={String(profile[field])} />
    ) : (
      <AutoInput
        field={field}
        label={label}
        initial={String(profile[field])}
        read={parse.count}
        inputMode="numeric"
        autosave={autosave}
      />
    );

  return (
    <Section id={SECTION.personal} title="Personal and academic details">
      <Photo profile={profile} />
      <dl className="grid gap-x-6 gap-y-2 type-body-dense sm:grid-cols-3">
        {[
          ['Registration number', profile.regNo],
          ['Department', profile.department.name],
          ['Batch', String(profile.graduationYear)],
        ].map(([term, value]) => (
          <div key={term}>
            <dt className="text-ink-muted">{term}</dt>
            <dd className="text-ink tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-4 sm:grid-cols-2">
        <AutoInput
          field="phone"
          label="Mobile number"
          hint="Printed on your resume. 10 digits."
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          // Stored as +91XXXXXXXXXX; shown as typed, "98765 43210".
          initial={profile.phone ? `${profile.phone.slice(3, 8)} ${profile.phone.slice(8)}` : ''}
          autosave={autosave}
        />
        {locked ? (
          <>
            <Locked
              label="Gender"
              value={profile.gender ? GENDER_LABEL[profile.gender] : 'Not given'}
            />
            <Locked label="Date of birth" value={formatDay(profile.dateOfBirth) || 'Not given'} />
          </>
        ) : (
          <>
            <Field label="Gender">
              <Select
                value={profile.gender ?? undefined}
                onValueChange={(value) => {
                  autosave.queue('gender', value as (typeof GENDER_OPTIONS)[number]);
                  void autosave.flush();
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choose" />
                </SelectTrigger>
                <SelectContent>
                  {GENDER_OPTIONS.map((g) => (
                    <SelectItem key={g} value={g}>
                      {GENDER_LABEL[g]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <AutoInput
              field="dateOfBirth"
              label="Date of birth"
              type="date"
              initial={profile.dateOfBirth ?? ''}
              autosave={autosave}
            />
          </>
        )}
        <div id="cgpa" className="scroll-mt-24">
          {locked ? (
            <Locked label="CGPA" value={profile.cgpa?.toFixed(2) ?? 'Not given'} />
          ) : (
            <AutoInput
              field="cgpa"
              label="CGPA"
              hint="As on your latest marksheet, like 8.42."
              initial={profile.cgpa?.toFixed(2) ?? ''}
              read={parse.decimal}
              inputMode="decimal"
              autosave={autosave}
            />
          )}
        </div>
        {count('gapYears', 'Gap years')}
        {count('activeBacklogs', 'Active backlogs')}
        {count('totalBacklogs', 'Total backlogs (including cleared)')}
      </div>
      {locked && <RequestChangeDialog profile={profile} />}
    </Section>
  );
}
