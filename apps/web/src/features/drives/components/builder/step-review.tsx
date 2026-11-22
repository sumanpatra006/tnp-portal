'use client';

import { publishProblems } from '@tnp/shared';
import { Button, toast } from '@tnp/ui';
import { SendIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { useCompanies } from '@/features/companies/api';
import { useDepartments } from '@/features/onboarding/api';
import { formatLpa, formatStipend } from '@/lib/money';
import { useDriveAction } from '../../api';
import {
  DRIVE_MODE_LABEL,
  DRIVE_TYPE_LABEL,
  formatWhen,
  PUBLISH_PROBLEM_LABEL,
  ROUND_TYPE_LABEL,
} from '../../labels';
import { ruleLines } from '../../rules';
import { toDriveInput, type BuilderValues } from './values';

const STEP_NAMES = ['Basics', 'Roles & CTC', 'Eligibility', 'Schedule'];

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-line py-3 sm:grid-cols-[200px_1fr]">
      <dt className="type-label text-ink-muted">{term}</dt>
      <dd className="type-body text-ink">{children}</dd>
    </div>
  );
}

export function StepReview({
  values,
  driveId,
  ready,
  onGoTo,
}: {
  values: BuilderValues;
  driveId: string;
  /** Everything typed is valid and saved. */
  ready: boolean;
  onGoTo: (step: number) => void;
}) {
  const router = useRouter();
  const publish = useDriveAction();
  const companies = useCompanies({ limit: 100 });
  const departments = useDepartments();
  const converted = toDriveInput(values);
  if (!converted.ok) {
    return (
      <FormAlert>
        Some fields still need fixing before this draft can be saved. The steps marked above show
        where.
      </FormAlert>
    );
  }
  const d = converted.input;
  const problems = publishProblems(
    {
      type: d.type,
      description: d.description ?? null,
      jobProfiles: d.jobProfiles.map((p) => ({ ctcPaise: p.ctcPaise ?? null })),
      registrationOpensAt: d.registrationOpensAt ?? null,
      registrationClosesAt: d.registrationClosesAt ?? null,
    },
    new Date(),
  );
  const company = companies.data?.data.find((c) => c.id === d.companyId)?.name ?? '…';
  const code = (id: string) => departments.data?.find((x) => x.id === id)?.code ?? '…';
  const rules = ruleLines(d.eligibility, code);

  return (
    <section aria-labelledby="review-title" className="flex max-w-3xl flex-col gap-6">
      <h2 id="review-title" className="type-title text-ink">
        Check and publish
      </h2>
      <dl>
        <Row term="Company">{company}</Row>
        <Row term="Drive">
          {d.title} · {DRIVE_TYPE_LABEL[d.type]} · {DRIVE_MODE_LABEL[d.mode]}
          {d.location && ` · ${d.location}`}
        </Row>
        <Row term="Roles">
          {d.jobProfiles.length === 0 ? (
            'None yet'
          ) : (
            <ul className="flex flex-col gap-1">
              {d.jobProfiles.map((p, i) => (
                <li key={i} className="tabular-nums">
                  {p.title || 'Untitled role'}
                  {p.ctcPaise != null && ` · ${formatLpa(p.ctcPaise)}`}
                  {p.stipendPaise != null && ` · ${formatStipend(p.stipendPaise)}`}
                  {p.openings != null && ` · ${p.openings} openings`}
                </li>
              ))}
            </ul>
          )}
        </Row>
        <Row term="Who can apply">
          {rules.length === 0 ? (
            'Every verified student'
          ) : (
            <ul className="flex flex-col gap-1 tabular-nums">
              {rules.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </Row>
        <Row term="Registration">
          {d.registrationOpensAt && d.registrationClosesAt ? (
            <span className="tabular-nums">
              {formatWhen(d.registrationOpensAt)} to {formatWhen(d.registrationClosesAt)}
            </span>
          ) : (
            'Not set'
          )}
        </Row>
        <Row term="Rounds">
          {d.rounds.length === 0 ? (
            'None yet'
          ) : (
            <ol className="flex flex-col gap-1">
              {d.rounds.map((r, i) => (
                <li key={i}>
                  {i + 1}. {r.name} ({ROUND_TYPE_LABEL[r.type]})
                  {r.scheduledAt && (
                    <span className="tabular-nums"> · {formatWhen(r.scheduledAt)}</span>
                  )}
                </li>
              ))}
            </ol>
          )}
        </Row>
      </dl>

      {problems.length > 0 && (
        <div className="flex flex-col gap-2" role="status">
          <h3 className="type-label text-ink">Before you can publish</h3>
          <ul className="flex flex-col gap-1">
            {problems.map((p) => {
              const { text, step } = PUBLISH_PROBLEM_LABEL[p];
              return (
                <li key={p} className="flex flex-wrap items-center gap-x-2 type-body text-ink">
                  {text}
                  <button
                    type="button"
                    onClick={() => onGoTo(step)}
                    className="min-h-11 text-ink underline underline-offset-[3px] focus-visible:outline-2 focus-visible:outline-ink"
                  >
                    Go to {STEP_NAMES[step]}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {publish.isError && <FormAlert>{errorMessage(publish.error)}</FormAlert>}
      <div className="flex flex-col gap-2">
        <Button
          icon={SendIcon}
          className="self-start"
          disabled={problems.length > 0 || !ready}
          loading={publish.isPending}
          onClick={() =>
            publish.mutate(
              { id: driveId, action: 'PUBLISH' },
              {
                onSuccess: (drive) => {
                  toast.success(`Published ${drive.title}.`);
                  router.push(`/tnp/drives/${drive.id}`);
                },
              },
            )
          }
        >
          Publish drive
        </Button>
        <p className="type-body-dense text-ink-muted">
          {ready
            ? 'Students who qualify see it once registration opens. After publishing, only the registration dates can change.'
            : 'Waiting for the latest changes to save…'}
        </p>
      </div>
    </section>
  );
}
