'use client';

import type { StudentProfileDto } from '@tnp/shared';
import { Button } from '@tnp/ui';
import { CircleCheckIcon, CircleIcon, SendIcon } from 'lucide-react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { useSubmitProfile } from '../api';
import { REQUIREMENT, REQUIREMENTS } from '../labels';

/** What is done, what is missing (each a link to its field), and the one action: submit. */
export function CompletenessRail({ profile }: { profile: StudentProfileDto }) {
  const submit = useSubmitProfile();
  const missing = new Set(profile.missing);
  const done = REQUIREMENTS.length - missing.size;
  const open =
    profile.verificationStatus === 'DRAFT' || profile.verificationStatus === 'CHANGES_REQUESTED';
  const canSubmit = open && profile.missing.length === 0;

  return (
    <aside
      aria-labelledby="completeness-title"
      className="flex flex-col gap-4 rounded-sheet border border-line bg-muted p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id="completeness-title" className="type-label text-ink">
          Profile checklist
        </h2>
        <p className="type-body-dense text-ink-muted tabular-nums">
          {done} of {REQUIREMENTS.length} done
        </p>
        <div
          role="progressbar"
          aria-label="Profile completeness"
          aria-valuemin={0}
          aria-valuemax={REQUIREMENTS.length}
          aria-valuenow={done}
          className="h-1.5 overflow-hidden rounded-full bg-surface"
        >
          <div
            className="h-full bg-creator-navy transition-[width] duration-200 motion-reduce:transition-none dark:bg-warm-highlight"
            style={{ width: `${(done / REQUIREMENTS.length) * 100}%` }}
          />
        </div>
      </div>
      <ul className="flex flex-col gap-1">
        {REQUIREMENTS.map((r) => {
          const ok = !missing.has(r);
          const Icon = ok ? CircleCheckIcon : CircleIcon;
          return (
            <li key={r}>
              <a
                href={REQUIREMENT[r].href}
                className="flex min-h-11 items-center gap-2 rounded-control px-1 type-body-dense text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-ink"
              >
                <Icon
                  aria-hidden
                  className={`size-4 shrink-0 ${ok ? 'text-success' : 'text-ink-muted'}`}
                />
                <span className={ok ? 'text-ink-muted' : ''}>{REQUIREMENT[r].label}</span>
                <span className="sr-only">{ok ? ', done' : ', missing'}</span>
              </a>
            </li>
          );
        })}
      </ul>
      {submit.isError && <FormAlert>{errorMessage(submit.error)}</FormAlert>}
      {open && (
        <Button
          icon={SendIcon}
          loading={submit.isPending}
          disabled={!canSubmit}
          onClick={() => submit.mutate()}
        >
          {profile.verificationStatus === 'CHANGES_REQUESTED'
            ? 'Resubmit for verification'
            : 'Submit for verification'}
        </Button>
      )}
      {open && missing.size > 0 && (
        <p className="type-body-dense text-ink-muted">Finish the missing items to submit.</p>
      )}
    </aside>
  );
}
