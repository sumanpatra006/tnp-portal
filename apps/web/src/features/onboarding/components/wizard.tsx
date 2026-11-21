'use client';

import { ONBOARDING_STEPS, STAGES, type InstitutionSettings, type Stage } from '@tnp/shared';
import { Spinner, StoleStatusColumn } from '@tnp/ui';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { BRAND_NAME } from '@/config/brand';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { useInstitution, useUpdateInstitution } from '../api';
import type { StepProps } from './step-actions';

// Only one step shows at a time, so each loads on its own.
const loading = () => <Spinner />;
const AcademicsStep = dynamic(() => import('./steps/academics-step').then((m) => m.AcademicsStep), {
  loading,
});
const BrandingStep = dynamic(() => import('./steps/branding-step').then((m) => m.BrandingStep), {
  loading,
});
const DepartmentsStep = dynamic(
  () => import('./steps/departments-step').then((m) => m.DepartmentsStep),
  { loading },
);
const ImportStep = dynamic(() => import('./steps/import-step').then((m) => m.ImportStep), {
  loading,
});
const InviteStep = dynamic(() => import('./steps/invite-step').then((m) => m.InviteStep), {
  loading,
});
const PolicyStep = dynamic(() => import('./steps/policy-step').then((m) => m.PolicyStep), {
  loading,
});

// The procession, draft to placed: each finished step adds a stripe to the stole.
const PROCESSION: Stage[] = STAGES.filter((s) => s !== 'not_selected' && s !== 'withdrawn');

const STEPS = [
  { title: 'College name' },
  { title: 'Departments' },
  { title: 'Academic settings' },
  { title: 'Placement policy' },
  { title: 'Import students' },
  { title: 'Invite T&P staff' },
] as const;

const clampStep = (value: number) => Math.min(Math.max(value, 1), ONBOARDING_STEPS);

function ProgressRail({ current, reached }: { current: number; reached: number }) {
  return (
    <nav aria-label="Setup steps">
      <ol className="flex gap-3 overflow-x-auto pb-2 lg:flex-col lg:gap-1 lg:overflow-visible">
        {STEPS.map((step, i) => {
          const n = i + 1;
          const state =
            n === current ? 'current' : n < reached ? 'done' : n === reached ? 'next' : 'later';
          const open = n <= reached;
          const body = (
            <>
              <StoleStatusColumn
                stage={PROCESSION[i] ?? 'draft'}
                label={`Step ${n}`}
                className={state === 'later' ? 'opacity-40' : undefined}
              />
              <span className="flex flex-col">
                <span className="type-body-dense text-ink-muted tabular-nums">Step {n}</span>
                <span
                  className={`type-label whitespace-nowrap ${state === 'later' ? 'text-ink-muted' : 'text-ink'}`}
                >
                  {step.title}
                  {state === 'done' && <span className="sr-only"> (done)</span>}
                </span>
              </span>
            </>
          );
          const row = `flex min-h-11 items-center gap-3 rounded-control px-2 py-1.5 ${
            state === 'current' ? 'bg-warm-highlight/40' : ''
          }`;
          return (
            <li key={step.title} className="shrink-0">
              {open && state !== 'current' ? (
                <Link href={`/onboarding?step=${n}`} className={`${row} hover:bg-muted`}>
                  {body}
                </Link>
              ) : (
                <div className={row} aria-current={state === 'current' ? 'step' : undefined}>
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** The first-run setup: six steps, each saved on its own so the admin can stop and resume. */
export function Wizard({ initial }: { initial: InstitutionSettings }) {
  const router = useRouter();
  const { data: institution = initial } = useInstitution(initial);
  const update = useUpdateInstitution();
  const reached = clampStep(institution.onboardingStep);
  const asked = Number(useSearchParams().get('step'));
  // A later step than the admin has reached is not open yet.
  const current = asked >= 1 && asked <= reached ? asked : reached;

  const go = async (step: number) => {
    if (step > ONBOARDING_STEPS) {
      await update.mutateAsync({ onboardingCompleted: true });
      router.replace('/tnp');
      return;
    }
    if (step > reached) await update.mutateAsync({ onboardingStep: step });
    router.replace(`/onboarding?step=${step}`);
  };
  const props: StepProps = {
    next: () => go(current + 1),
    skip: current > 2 ? () => go(current + 1) : undefined,
    moving: update.isPending,
  };

  const steps: Record<number, ReactNode> = {
    1: <BrandingStep institution={institution} {...props} />,
    2: <DepartmentsStep {...props} />,
    3: <AcademicsStep institution={institution} {...props} />,
    4: <PolicyStep {...props} />,
    5: <ImportStep {...props} />,
    6: <InviteStep {...props} />,
  };

  return (
    <div className="min-h-dvh bg-surface">
      <header className="flex h-14 items-center justify-between gap-4 border-b border-line px-4 sm:px-8">
        <p className="type-label uppercase text-ink">{BRAND_NAME}</p>
        <p className="truncate type-body-dense text-ink-muted">{institution.name}</p>
      </header>
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-8 lg:grid-cols-[240px_minmax(0,1fr)] lg:py-12">
        <ProgressRail current={current} reached={reached} />
        <main id="main" className="flex max-w-2xl flex-col gap-8">
          <header className="flex flex-col gap-2">
            <p className="type-body-dense text-ink-muted tabular-nums">
              Step {current} of {ONBOARDING_STEPS}
            </p>
            <h1 className="type-headline text-ink">{STEPS[current - 1]?.title}</h1>
          </header>
          {update.isError && <FormAlert>{errorMessage(update.error)}</FormAlert>}
          {steps[current]}
        </main>
      </div>
    </div>
  );
}
