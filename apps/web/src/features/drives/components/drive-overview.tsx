'use client';

import type { DriveDto, DriveStatus } from '@tnp/shared';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
  ErrorState,
  Skeleton,
  Tag,
  toast,
} from '@tnp/ui';
import { ArrowLeftIcon, ExternalLinkIcon, MailIcon, PencilIcon, UsersIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { useDepartments } from '@/features/onboarding/api';
import { ConfirmRemove } from '@/features/profile/components/confirm-remove';
import { formatLpa, formatStipend } from '@/lib/money';
import {
  useDeleteDraft,
  useDrive,
  useDriveAction,
  useEligibleCount,
  type DriveAction,
} from '../api';
import {
  DRIVE_MODE_LABEL,
  DRIVE_STATUS_LABEL,
  DRIVE_TYPE_LABEL,
  formatWhen,
  REASON_LABEL,
  ROUND_TYPE_LABEL,
} from '../labels';
import { ruleLines } from '../rules';

const linkClass =
  'inline-flex items-center gap-1 text-ink underline underline-offset-[3px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink';

type Move = { action: DriveAction; label: string; confirm: string; primary?: boolean };

/** The moves T&P can make from each status; the first primary one is the view's main action. */
const MOVES: Partial<Record<DriveStatus, Move[]>> = {
  PUBLISHED: [
    {
      action: 'OPEN',
      label: 'Open registration now',
      confirm: 'Students who qualify can apply from now on, ahead of the scheduled time.',
    },
    { action: 'CANCEL', label: 'Cancel drive', confirm: 'Students will no longer see this drive.' },
  ],
  REGISTRATION_OPEN: [
    {
      action: 'CLOSE',
      label: 'Close registration now',
      confirm: 'No more students can apply, even before the scheduled closing time.',
    },
    {
      action: 'CANCEL',
      label: 'Cancel drive',
      confirm: 'Students will no longer see this drive or be able to apply.',
    },
  ],
  REGISTRATION_CLOSED: [
    {
      action: 'START',
      label: 'Start rounds',
      confirm: 'The rounds begin. The drive can no longer be cancelled.',
      primary: true,
    },
  ],
  IN_PROGRESS: [
    {
      action: 'DECLARE_RESULTS',
      label: 'Declare results',
      confirm: 'The final results are published to students.',
      primary: true,
    },
  ],
  RESULTS_DECLARED: [
    {
      action: 'CLOSE_DRIVE',
      label: 'Close drive',
      confirm: 'The drive is finished and kept for records.',
      primary: true,
    },
  ],
};

const EVENT_TEXT: Record<string, string> = {
  PUBLISH: 'Published',
  OPEN: 'Registration opened',
  CLOSE: 'Registration closed',
  START: 'Rounds started',
  DECLARE_RESULTS: 'Results declared',
  CLOSE_DRIVE: 'Drive closed',
  CANCEL: 'Cancelled',
};

function ConfirmMove({
  move,
  onConfirm,
  busy,
}: {
  move: Move;
  onConfirm: () => void;
  busy: boolean;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant={
            move.primary ? 'primary' : move.action === 'CANCEL' ? 'destructive' : 'secondary'
          }
          disabled={busy}
        >
          {move.label}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{move.label}?</AlertDialogTitle>
          <AlertDialogDescription>{move.confirm} This cannot be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Not now</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{move.label}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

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

function Eligible({ drive }: { drive: DriveDto }) {
  const count = useEligibleCount(drive.id);
  if (count.isPending) return <Skeleton className="h-6 w-64" />;
  if (count.isError) return <FormAlert>{errorMessage(count.error)}</FormAlert>;
  const top = count.data.reasons.slice(0, 3);
  return (
    <div className="flex flex-col gap-1">
      <p className="type-body text-ink">
        <span className="tabular-nums">
          {count.data.eligible} of {count.data.total}
        </span>{' '}
        verified students meet these rules now.
      </p>
      {top.length > 0 && (
        <>
          <p className="type-body-dense text-ink-muted">Most often missed:</p>
          <ul className="flex flex-col gap-0.5 type-body-dense text-ink">
            {top.map((r) => (
              <li key={r.code}>
                {REASON_LABEL[r.code]}: <span className="tabular-nums">{r.count}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Overview({ drive: d }: { drive: DriveDto }) {
  const router = useRouter();
  const act = useDriveAction();
  const remove = useDeleteDraft();
  const departments = useDepartments();
  const code = (id: string) => departments.data?.find((x) => x.id === id)?.code ?? '…';
  const rules = ruleLines(d.eligibility, code);
  const moves = MOVES[d.status] ?? [];

  const run = (move: Move) =>
    act.mutate(
      { id: d.id, action: move.action },
      { onSuccess: (next) => toast.success(`${d.title}: ${DRIVE_STATUS_LABEL[next.status]}.`) },
    );

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <Link
        href="/tnp/drives"
        className={`${linkClass} min-h-11 self-start no-underline hover:underline`}
      >
        <ArrowLeftIcon aria-hidden className="size-4" /> All drives
      </Link>
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-2">
            <h1 className="type-headline text-ink">{d.title}</h1>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 type-body text-ink-muted">
              <Link href={`/tnp/companies/${d.company.id}`} className={linkClass}>
                {d.company.name}
              </Link>
              <Tag>{DRIVE_STATUS_LABEL[d.status]}</Tag>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {d.status !== 'CANCELLED' && (
              <Button variant="secondary" asChild>
                <Link href={`/tnp/drives/${d.id}/email`}>
                  <MailIcon aria-hidden />
                  Email company
                </Link>
              </Button>
            )}
            {d.status !== 'DRAFT' && d.status !== 'CANCELLED' && (
              <Button variant="secondary" asChild>
                <Link href={`/tnp/drives/${d.id}/applicants`}>
                  <UsersIcon aria-hidden />
                  Applicants
                </Link>
              </Button>
            )}
            {d.status === 'DRAFT' && (
              <>
                <Button asChild>
                  <Link href={`/tnp/drives/${d.id}/edit`}>
                    <PencilIcon aria-hidden />
                    Continue editing
                  </Link>
                </Button>
                <ConfirmRemove
                  name="this draft"
                  showLabel
                  description="The draft is deleted. Nothing was published."
                  disabled={remove.isPending}
                  onConfirm={() =>
                    remove.mutate(d.id, {
                      onSuccess: () => {
                        toast.success('Draft deleted.');
                        router.push('/tnp/drives');
                      },
                    })
                  }
                />
              </>
            )}
            {moves.map((m) => (
              <ConfirmMove key={m.action} move={m} busy={act.isPending} onConfirm={() => run(m)} />
            ))}
          </div>
        </div>
        {(act.isError || remove.isError) && (
          <FormAlert>{errorMessage(act.error ?? remove.error)}</FormAlert>
        )}
      </header>

      <dl className="grid gap-x-6 gap-y-3 type-body sm:grid-cols-2">
        <div>
          <dt className="type-label text-ink-muted">Kind</dt>
          <dd className="text-ink">
            {DRIVE_TYPE_LABEL[d.type]} · {DRIVE_MODE_LABEL[d.mode]}
            {d.location && ` · ${d.location}`}
          </dd>
        </div>
        <div>
          <dt className="type-label text-ink-muted">Registration</dt>
          <dd className="text-ink tabular-nums">
            {d.registrationOpensAt && d.registrationClosesAt
              ? `${formatWhen(d.registrationOpensAt)} to ${formatWhen(d.registrationClosesAt)}`
              : 'Not set'}
          </dd>
        </div>
        {d.externalTestLink && (
          <div>
            <dt className="type-label text-ink-muted">Online test</dt>
            <dd>
              <a
                href={d.externalTestLink}
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
              >
                Open the test link
                <ExternalLinkIcon aria-hidden className="size-4" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </dd>
          </div>
        )}
      </dl>

      <Section id="jd" title="Job description">
        {d.description ? (
          <p className="max-w-measure whitespace-pre-line type-body text-ink">{d.description}</p>
        ) : (
          <p className="type-body text-ink-muted">Not written yet.</p>
        )}
      </Section>

      <Section id="roles" title="Roles">
        {d.jobProfiles.length === 0 ? (
          <p className="type-body text-ink-muted">No roles yet.</p>
        ) : (
          <table className="w-full type-body-dense">
            <caption className="sr-only">Roles and pay</caption>
            <thead>
              <tr className="border-b border-line text-left">
                <th scope="col" className="h-10 font-semibold">
                  Role
                </th>
                <th scope="col" className="h-10 text-right font-semibold">
                  CTC
                </th>
                <th scope="col" className="h-10 text-right font-semibold">
                  Stipend
                </th>
                <th scope="col" className="h-10 text-right font-semibold">
                  Openings
                </th>
              </tr>
            </thead>
            <tbody>
              {d.jobProfiles.map((p) => (
                <tr key={p.id} className="border-b border-line">
                  <th scope="row" className="h-12 text-left font-normal text-ink">
                    {p.title}
                  </th>
                  <td className="h-12 text-right tabular-nums">
                    {p.ctcPaise === null ? '—' : formatLpa(p.ctcPaise)}
                  </td>
                  <td className="h-12 text-right tabular-nums">
                    {p.stipendPaise === null ? '—' : formatStipend(p.stipendPaise)}
                  </td>
                  <td className="h-12 text-right tabular-nums">{p.openings ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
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
        <Eligible drive={d} />
      </Section>

      <Section id="rounds" title="Rounds">
        {d.rounds.length === 0 ? (
          <p className="type-body text-ink-muted">No rounds yet.</p>
        ) : (
          <ol className="flex flex-col gap-2 type-body">
            {d.rounds.map((r) => (
              <li key={r.id} className="flex flex-wrap gap-x-2 text-ink">
                <span className="tabular-nums">{r.sequence}.</span>
                <span>
                  {r.name} ({ROUND_TYPE_LABEL[r.type]})
                  {r.isFinal && d.rounds.length > 1 && ', final'}
                </span>
                {r.scheduledAt && (
                  <span className="text-ink-muted tabular-nums">{formatWhen(r.scheduledAt)}</span>
                )}
                {r.venue && <span className="text-ink-muted">{r.venue}</span>}
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Section id="history" title="History">
        {d.events.length === 0 ? (
          <p className="type-body text-ink-muted">Not published yet.</p>
        ) : (
          <ol className="flex flex-col gap-2 type-body">
            {[...d.events].reverse().map((e) => (
              <li key={e.createdAt + e.event} className="flex flex-wrap gap-x-3">
                <span className="text-ink">
                  {EVENT_TEXT[e.event] ?? e.event}
                  {e.actorId ? '' : ' on schedule'}
                </span>
                <span className="text-ink-muted tabular-nums">{formatWhen(e.createdAt)}</span>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  );
}

export function DriveOverview({ id }: { id: string }) {
  const drive = useDrive(id);
  if (drive.isPending) {
    return (
      <div className="flex max-w-4xl flex-col gap-4" aria-busy>
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  if (drive.isError) {
    return (
      <ErrorState
        title="This drive could not be loaded"
        description={errorMessage(drive.error)}
        action={
          <Button variant="secondary" onClick={() => void drive.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  return <Overview drive={drive.data} />;
}
