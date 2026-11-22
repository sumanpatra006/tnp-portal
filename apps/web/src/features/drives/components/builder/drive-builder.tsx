'use client';

import type { CreateDriveInput, DriveDto } from '@tnp/shared';
import { Button } from '@tnp/ui';
import { ArrowLeftIcon, ArrowRightIcon, CircleAlertIcon, SaveIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { ApiError } from '@/lib/api';
import { useSaveDrive } from '../../api';
import { DriveSaveStatus, type SaveState } from './save-status';
import { StepBasics } from './step-basics';
import { StepEligibility } from './step-eligibility';
import { StepReview } from './step-review';
import { StepRoles } from './step-roles';
import { StepSchedule } from './step-schedule';
import { EMPTY_VALUES, fieldFor, fromDrive, toDriveInput, type BuilderValues } from './values';

export const STEPS = ['Basics', 'Roles & CTC', 'Eligibility', 'Schedule', 'Review & publish'];
const AUTOSAVE_MS = 800;

/** Which step shows a field, so a step with a problem can be marked. */
const stepOf = (field: string): number =>
  field.startsWith('roles')
    ? 1
    : field.startsWith('rules')
      ? 2
      : field.startsWith('rounds') || field === 'opensAt' || field === 'closesAt'
        ? 3
        : 0;

const isFieldErrors = (v: unknown): v is { path: string; message: string }[] =>
  Array.isArray(v) && v.every((d) => typeof (d as { path?: unknown }).path === 'string');

/**
 * The drive builder. A new drive is saved as a draft once its basics are filled in; from then on
 * every change saves itself 800 ms after the last edit.
 */
export function DriveBuilder({ drive }: { drive?: DriveDto }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const step = Math.min(Math.max(Number(params.get('step') ?? 0) || 0, 0), STEPS.length - 1);
  const id = drive?.id;

  const form = useForm<BuilderValues>({ defaultValues: drive ? fromDrive(drive) : EMPTY_VALUES });
  const values = useWatch({ control: form.control }) as BuilderValues;
  const save = useSaveDrive();
  const [state, setState] = useState<SaveState>('idle');
  const [alert, setAlert] = useState<string>();
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  // A new drive shows its problems only once T&P tries to save it.
  const [attempted, setAttempted] = useState(false);

  const converted = toDriveInput(values);
  const errors =
    id || attempted ? { ...(converted.ok ? {} : converted.errors), ...serverErrors } : {};
  const body = converted.ok ? JSON.stringify(converted.input) : null;
  // What the server last stored, so unchanged values are never sent again.
  const saved = useRef(body);

  const goTo = (n: number) => {
    const next = new URLSearchParams(params);
    next.set('step', String(n));
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    window.scrollTo({ top: 0 });
  };

  const send = async (input: CreateDriveInput, json: string) => {
    setState('saving');
    setAlert(undefined);
    try {
      const result = await save.mutateAsync({ id, body: input });
      saved.current = json;
      setServerErrors({});
      setState('saved');
      return result;
    } catch (error) {
      const details = error instanceof ApiError ? error.details : undefined;
      if (isFieldErrors(details)) {
        setServerErrors(
          Object.fromEntries(details.map((d) => [fieldFor(d.path.split('.')), d.message])),
        );
      }
      setState(error instanceof TypeError ? 'offline' : 'error');
      setAlert(errorMessage(error));
      return undefined;
    }
  };

  useEffect(() => {
    if (!id || !converted.ok || body === saved.current) return;
    setState('waiting');
    const timer = setTimeout(() => void send(converted.input, body ?? ''), AUTOSAVE_MS);
    return () => clearTimeout(timer);
    // `body` captures every change to the form.
  }, [id, body]);

  /** Step 1 of a new drive: create the draft, then carry on in its own builder. */
  const createDraft = async () => {
    setAttempted(true);
    if (!converted.ok) return;
    const created = await send(converted.input, body ?? '');
    if (created) router.replace(`/tnp/drives/${created.id}/edit?step=1`);
  };

  const problemSteps = new Set(Object.keys(errors).map(stepOf));
  const shownState: SaveState = !converted.ok && id ? 'invalid' : state;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-2">
          <Link
            href={id ? `/tnp/drives/${id}` : '/tnp/drives'}
            className="inline-flex min-h-11 items-center gap-1 self-start type-body-dense text-ink underline-offset-[3px] hover:underline focus-visible:outline-2 focus-visible:outline-ink"
          >
            <ArrowLeftIcon aria-hidden className="size-4" />
            {id ? 'Drive overview' : 'All drives'}
          </Link>
          <h1 className="type-headline text-ink">{id ? 'Edit draft drive' : 'New drive'}</h1>
        </div>
        {id && (
          <DriveSaveStatus
            state={shownState}
            onRetry={() => converted.ok && void send(converted.input, body ?? '')}
          />
        )}
      </header>

      <nav aria-label="Steps">
        <ol className="flex flex-wrap gap-1 border-b border-line">
          {STEPS.map((label, i) => {
            const reachable = Boolean(id) || i === 0;
            return (
              <li key={label}>
                <button
                  type="button"
                  disabled={!reachable}
                  aria-current={i === step ? 'step' : undefined}
                  onClick={() => goTo(i)}
                  className="-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 border-transparent px-3 type-label text-ink-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-60 aria-[current=step]:border-ink aria-[current=step]:text-ink focus-visible:outline-2 focus-visible:outline-ink"
                >
                  <span className="tabular-nums">{i + 1}.</span> {label}
                  {problemSteps.has(i) && i !== 4 && (
                    <>
                      <CircleAlertIcon aria-hidden className="size-4 text-danger" />
                      <span className="sr-only">(needs attention)</span>
                    </>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <form
        noValidate
        aria-label={STEPS[step]}
        onSubmit={(event) => event.preventDefault()}
        className="flex flex-col gap-6"
      >
        {step === 0 && <StepBasics form={form} errors={errors} />}
        {step === 1 && <StepRoles form={form} errors={errors} />}
        {step === 2 && id && (
          <StepEligibility
            form={form}
            errors={errors}
            driveId={id}
            saving={state === 'waiting' || state === 'saving'}
          />
        )}
        {step === 3 && <StepSchedule form={form} errors={errors} />}
        {step === 4 && id && (
          <StepReview
            values={values}
            driveId={id}
            ready={converted.ok && body === saved.current}
            onGoTo={goTo}
          />
        )}
      </form>

      {alert && <FormAlert>{alert}</FormAlert>}

      <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4">
        {step > 0 ? (
          <Button variant="ghost" icon={ArrowLeftIcon} onClick={() => goTo(step - 1)}>
            Back
          </Button>
        ) : (
          <span />
        )}
        {!id ? (
          <Button
            variant="secondary"
            icon={SaveIcon}
            loading={save.isPending}
            onClick={() => void createDraft()}
          >
            Save draft and continue
          </Button>
        ) : (
          step < STEPS.length - 1 && (
            <Button variant="secondary" onClick={() => goTo(step + 1)}>
              Next: {STEPS[step + 1]}
              <ArrowRightIcon aria-hidden className="size-4" />
            </Button>
          )
        )}
      </div>
    </div>
  );
}
