'use client';

import type { StudentDriveDto } from '@tnp/shared';
import {
  Button,
  Field,
  RadioGroup,
  RadioGroupItem,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
} from '@tnp/ui';
import { CircleCheckIcon, ExternalLinkIcon, SendIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { useResume } from '@/features/resume/api';
import { ApiError } from '@/lib/api';
import { formatLpa, formatStipend } from '@/lib/money';
import { useApply } from '../api';

const linkClass =
  'inline-flex items-center gap-1 text-ink underline underline-offset-[3px] focus-visible:outline-2 focus-visible:outline-ink';

const pay = (p: StudentDriveDto['jobProfiles'][number]) =>
  [
    p.ctcPaise !== null && formatLpa(p.ctcPaise),
    p.stipendPaise !== null && formatStipend(p.stipendPaise),
  ]
    .filter(Boolean)
    .join(' · ');

/** The resume that goes with the application, as it is now. */
function ResumePreview() {
  const resume = useResume();
  if (resume.isPending || resume.data?.status === 'RENDERING') {
    return (
      <div className="flex flex-col gap-2" role="status">
        <p className="type-body-dense text-ink-muted">Preparing your resume…</p>
        <Skeleton className="hidden aspect-[210/297] w-full md:block" />
      </div>
    );
  }
  if (resume.isError || !resume.data?.url) {
    return (
      <p className="type-body-dense text-ink-muted">
        Your resume preview is not available right now. It is still sent with your application.
      </p>
    );
  }
  return (
    <>
      <a
        href={resume.data.url}
        target="_blank"
        rel="noopener noreferrer"
        className={`${linkClass} min-h-11 md:hidden`}
      >
        <ExternalLinkIcon aria-hidden className="size-4" />
        Open your resume
        <span className="sr-only">(opens in a new tab)</span>
      </a>
      <iframe
        src={resume.data.url}
        title="Your resume (PDF)"
        className="hidden aspect-[210/297] w-full rounded-sheet border border-line bg-surface md:block"
      />
    </>
  );
}

/**
 * Confirms an application: the role, and the profile and resume as they are now, which T&P and
 * the company see. One key per opening, so a double tap applies once.
 */
export function ApplySheet({
  drive,
  open,
  onOpenChange,
}: {
  drive: StudentDriveDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const apply = useApply();
  const [roleId, setRoleId] = useState(drive.jobProfiles[0]?.id ?? '');
  const [key, setKey] = useState(() => crypto.randomUUID());
  const role = drive.jobProfiles.find((p) => p.id === roleId);

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setKey(crypto.randomUUID());
          apply.reset();
        }
        onOpenChange(next);
      }}
    >
      <SheetContent className="flex w-full flex-col gap-6 overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>Apply to {drive.title}</SheetTitle>
          <SheetDescription>{drive.company.name}</SheetDescription>
        </SheetHeader>

        {apply.isSuccess ? (
          <div className="flex flex-col gap-4" role="status">
            <p className="flex items-start gap-2 type-body text-ink">
              <CircleCheckIcon aria-hidden className="mt-1 size-5 shrink-0 text-success" />
              You applied for {apply.data.jobProfile.title}. T&P and {drive.company.name} see your
              profile and resume as they were just now.
            </p>
            <Button asChild className="self-start">
              <Link href="/student/applications">See your applications</Link>
            </Button>
          </div>
        ) : (
          <form
            className="flex flex-col gap-6"
            onSubmit={(event) => {
              event.preventDefault();
              if (role) apply.mutate({ jobProfileId: role.id, key });
            }}
          >
            {drive.jobProfiles.length > 1 ? (
              <fieldset className="flex flex-col gap-2">
                <legend className="type-label text-ink">Which role?</legend>
                <RadioGroup value={roleId} onValueChange={setRoleId}>
                  {drive.jobProfiles.map((p) => (
                    <Field
                      key={p.id}
                      label={`${p.title}${pay(p) ? ` · ${pay(p)}` : ''}`}
                      orientation="horizontal"
                      className="min-h-11"
                    >
                      <RadioGroupItem value={p.id} />
                    </Field>
                  ))}
                </RadioGroup>
              </fieldset>
            ) : (
              role && (
                <p className="type-body text-ink">
                  Role: <span className="font-semibold">{role.title}</span>
                  {pay(role) && <span className="tabular-nums"> · {pay(role)}</span>}
                </p>
              )
            )}

            <section aria-labelledby="apply-resume" className="flex flex-col gap-2">
              <h3 id="apply-resume" className="type-label text-ink">
                Your resume
              </h3>
              <ResumePreview />
              <p className="type-body-dense text-ink-muted">
                A copy of your profile and this resume is kept with the application; later changes
                to your profile do not alter it.{' '}
                <Link href="/student/profile" className={linkClass}>
                  Edit your profile first
                </Link>
              </p>
            </section>

            {apply.isError && (
              <FormAlert>
                {apply.error instanceof ApiError ? apply.error.message : errorMessage(apply.error)}
              </FormAlert>
            )}
            <Button type="submit" icon={SendIcon} loading={apply.isPending} className="self-start">
              Submit application
            </Button>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}
