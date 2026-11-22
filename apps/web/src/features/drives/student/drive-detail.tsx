'use client';

import type { StudentDriveDto } from '@tnp/shared';
import { Button, ErrorState, Skeleton, Tag } from '@tnp/ui';
import { ArrowLeftIcon, CircleAlertIcon, CircleCheckIcon, SendIcon } from 'lucide-react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useState, type ReactNode } from 'react';
import { useMyApplications } from '@/features/applications/api';
import { APPLICATION_STATUS_LABEL } from '@/features/applications/labels';
import { errorMessage } from '@/features/auth/errors';
import { formatLpa, formatStipend } from '@/lib/money';
import { useMyDrive } from '../api';
import { DRIVE_MODE_LABEL, DRIVE_TYPE_LABEL, formatWhen, ROUND_TYPE_LABEL } from '../labels';
import { ruleLines } from '../rules';
import { EligibilityTag } from './eligibility-tag';
import { timingText } from './format';

// Loaded when the student applies.
const ApplySheet = dynamic(() =>
  import('@/features/applications/components/apply-sheet').then((m) => m.ApplySheet),
);

const linkClass =
  'inline-flex items-center gap-1 text-ink underline underline-offset-[3px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 border-t border-line pt-5">
      <h2 id={id} className="type-title text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Why the Apply button is or is not usable, in the student's terms. */
function applyNote(d: StudentDriveDto): ReactNode {
  if (!d.profileVerified)
    return (
      <>
        Only verified profiles can apply.{' '}
        <Link href="/student/profile" className={linkClass}>
          Check your profile
        </Link>
      </>
    );
  if (!d.eligible) return 'You do not meet this drive’s rules, listed above.';
  if (d.status === 'PUBLISHED')
    return d.registrationOpensAt
      ? `Registration opens ${formatWhen(d.registrationOpensAt)}.`
      : 'Registration has not opened yet.';
  return 'Your profile and resume as they are now go with your application.';
}

/** Apply, or what happened to the application already made. */
function ApplyArea({ d }: { d: StudentDriveDto }) {
  const [open, setOpen] = useState(false);
  const applications = useMyApplications();
  const mine = applications.data?.find((a) => a.drive.id === d.id && a.status !== 'WITHDRAWN');
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      {mine ? (
        <p className="type-body text-ink">
          You applied for {mine.jobProfile.title} on {formatWhen(mine.appliedAt)}:{' '}
          <span className="type-label">{APPLICATION_STATUS_LABEL[mine.status]}</span>.{' '}
          <Link href="/student/applications" className={linkClass}>
            Your applications
          </Link>
        </p>
      ) : (
        <>
          <Button
            icon={SendIcon}
            disabled={!d.canApply || applications.isPending}
            className="self-start"
            onClick={() => setOpen(true)}
          >
            Apply
          </Button>
          <p className="type-body-dense text-ink-muted">{applyNote(d)}</p>
        </>
      )}
      {/* Outside the switch: it stays open to show its success after the list refreshes. */}
      {open && <ApplySheet drive={d} open={open} onOpenChange={setOpen} />}
    </div>
  );
}

function Detail({ d }: { d: StudentDriveDto }) {
  // Students do not see department codes; the reasons already say if theirs is left out.
  const rules = ruleLines({ ...d.eligibility, allowedDepartmentIds: undefined }, () => '');
  if (d.eligibility.allowedDepartmentIds) rules.push('Only some departments');

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Link
        href="/student/drives"
        className={`${linkClass} min-h-11 self-start no-underline hover:underline`}
      >
        <ArrowLeftIcon aria-hidden className="size-4" /> All drives
      </Link>
      <header className="flex flex-col gap-3">
        <h1 className="type-headline text-ink">{d.title}</h1>
        <p className="type-body text-ink-muted">{d.company.name}</p>
        <div className="flex flex-wrap items-center gap-2">
          <EligibilityTag eligible={d.eligible} />
          <Tag>{DRIVE_TYPE_LABEL[d.type]}</Tag>
          <Tag>{DRIVE_MODE_LABEL[d.mode]}</Tag>
        </div>
      </header>

      <dl className="grid gap-x-6 gap-y-3 type-body sm:grid-cols-2">
        <div>
          <dt className="type-label text-ink-muted">Registration</dt>
          <dd className="text-ink tabular-nums">
            {timingText(d)}
            {d.registrationClosesAt && (
              <span className="block type-body-dense text-ink-muted">
                Closes {formatWhen(d.registrationClosesAt)}
              </span>
            )}
          </dd>
        </div>
        {d.location && (
          <div>
            <dt className="type-label text-ink-muted">Location</dt>
            <dd className="text-ink">{d.location}</dd>
          </div>
        )}
      </dl>

      <section
        aria-labelledby="eligibility-title"
        className="flex flex-col gap-3 rounded-sheet border border-line bg-muted p-4"
      >
        <h2 id="eligibility-title" className="type-title text-ink">
          Can you apply?
        </h2>
        {d.eligible ? (
          <p className="flex items-start gap-2 type-body text-ink">
            <CircleCheckIcon aria-hidden className="mt-1 size-4 shrink-0 text-success" />
            You meet every rule for this drive.
          </p>
        ) : (
          <>
            <p className="type-body text-ink">
              Not yet. You miss{' '}
              {d.reasons.length === 1 ? 'this rule' : `these ${d.reasons.length} rules`}:
            </p>
            <ul className="flex flex-col gap-2">
              {d.reasons.map((r) => (
                <li key={r.code} className="flex items-start gap-2 type-body text-ink tabular-nums">
                  <CircleAlertIcon aria-hidden className="mt-1 size-4 shrink-0 text-danger" />
                  {r.message}
                </li>
              ))}
            </ul>
          </>
        )}
        <ApplyArea d={d} />
      </section>

      <Section id="jd" title="About the job">
        {d.description ? (
          <p className="max-w-measure whitespace-pre-line type-body text-ink">{d.description}</p>
        ) : (
          <p className="type-body text-ink-muted">No description yet.</p>
        )}
      </Section>

      <Section id="roles" title="Roles and pay">
        <ul className="flex flex-col gap-2">
          {d.jobProfiles.map((p) => (
            <li
              key={p.id}
              className="flex flex-col rounded-sheet border border-line bg-surface p-3"
            >
              <span className="type-label text-ink">{p.title}</span>
              <span className="type-body-dense text-ink tabular-nums">
                {[
                  p.ctcPaise !== null && `CTC ${formatLpa(p.ctcPaise)}`,
                  p.stipendPaise !== null && `Stipend ${formatStipend(p.stipendPaise)}`,
                  p.openings !== null && `${p.openings} openings`,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Pay not stated'}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="rules" title="Who can apply">
        {rules.length === 0 ? (
          <p className="type-body text-ink">Every verified student.</p>
        ) : (
          <ul className="flex list-disc flex-col gap-1 pl-5 type-body text-ink tabular-nums">
            {rules.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="rounds" title="Selection rounds">
        {d.rounds.length === 0 ? (
          <p className="type-body text-ink-muted">The company has not shared its rounds yet.</p>
        ) : (
          <ol className="flex flex-col gap-2 type-body">
            {d.rounds.map((r) => (
              <li key={r.id} className="flex flex-col">
                <span className="text-ink">
                  <span className="tabular-nums">{r.sequence}.</span> {r.name}
                  <span className="text-ink-muted"> · {ROUND_TYPE_LABEL[r.type]}</span>
                </span>
                {r.scheduledAt && (
                  <span className="type-body-dense text-ink-muted tabular-nums">
                    {formatWhen(r.scheduledAt)}
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  );
}

export function DriveDetail({ id }: { id: string }) {
  const drive = useMyDrive(id);
  if (drive.isPending) {
    return (
      <div className="flex max-w-3xl flex-col gap-4" aria-busy>
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (drive.isError) {
    return (
      <ErrorState
        title="This drive could not be loaded"
        description={errorMessage(drive.error)}
        action={
          <Button variant="secondary" asChild>
            <Link href="/student/drives">Back to drives</Link>
          </Button>
        }
      />
    );
  }
  return <Detail d={drive.data} />;
}
