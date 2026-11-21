'use client';

import { SUBSCRIPTION_STATUSES, type PlatformInstitutionDetail } from '@tnp/shared';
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
  Field,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Tag,
} from '@tnp/ui';
import { format } from 'date-fns';
import { UserRoundCogIcon } from 'lucide-react';
import { useState } from 'react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { ROLE_HOME } from '@/features/auth/routes';
import { useImpersonate, useInstitutionDetail, useOverridePlan, useSetActive } from '../api';
import { ROLE_LABEL, STATUS_LABEL } from '../labels';

const KEEP_STATUS = 'keep';

function PlanOverride({ detail }: { detail: PlatformInstitutionDetail }) {
  const { institution, plans } = detail;
  const override = useOverridePlan(institution.id);
  const [planCode, setPlanCode] = useState(institution.plan?.code ?? plans[0]?.code ?? '');
  const [status, setStatus] = useState<string>(KEEP_STATUS);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        override.mutate({
          planCode,
          ...(status === KEEP_STATUS
            ? {}
            : { status: status as (typeof SUBSCRIPTION_STATUSES)[number] }),
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Plan">
          <Select value={planCode} onValueChange={setPlanCode}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {plans.map((p) => (
                <SelectItem key={p.code} value={p.code}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Subscription status">
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={KEEP_STATUS}>Keep as it is</SelectItem>
              {SUBSCRIPTION_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {STATUS_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      {override.isError && <FormAlert>{errorMessage(override.error)}</FormAlert>}
      {override.isSuccess && <FormAlert tone="success">Plan updated.</FormAlert>}
      <Button
        type="submit"
        variant="secondary"
        icon={UserRoundCogIcon}
        loading={override.isPending}
        className="self-start"
      >
        Override plan
      </Button>
    </form>
  );
}

function Suspension({ detail }: { detail: PlatformInstitutionDetail }) {
  const { institution } = detail;
  const setActive = useSetActive(institution.id);

  if (!institution.isActive) {
    return (
      <div className="flex flex-col gap-3">
        <p className="type-body text-ink-muted">Suspended: nobody at this college can sign in.</p>
        <Button
          variant="secondary"
          className="self-start"
          disabled={setActive.isPending}
          onClick={() => setActive.mutate(true)}
        >
          Reactivate
        </Button>
      </div>
    );
  }
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="destructive" className="self-start">
          Suspend college
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Suspend {institution.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Everyone at the college is signed out and nobody can sign in until you reactivate it.
            Their data stays as it is.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it active</AlertDialogCancel>
          <AlertDialogAction onClick={() => setActive.mutate(false)}>Suspend</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Staff({ detail }: { detail: PlatformInstitutionDetail }) {
  const impersonate = useImpersonate();
  const act = (userId: string) =>
    impersonate.mutate(userId, {
      // A full load, so the app starts over as the user, with the banner.
      onSuccess: (user) => window.location.assign(ROLE_HOME[user.role]),
    });

  if (detail.staff.length === 0) {
    return <p className="type-body text-ink-muted">No staff accounts yet.</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      {impersonate.isError && <FormAlert>{errorMessage(impersonate.error)}</FormAlert>}
      <div className="overflow-x-auto rounded-sheet border border-line">
        <table className="w-full type-body-dense">
          <caption className="sr-only">Staff accounts</caption>
          <thead className="bg-muted text-left">
            <tr>
              <th scope="col" className="h-10 px-3 type-label">
                Name
              </th>
              <th scope="col" className="h-10 px-3 type-label">
                Role
              </th>
              <th scope="col" className="h-10 px-3 type-label">
                Status
              </th>
              <th scope="col" className="h-10 px-3">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {detail.staff.map((s) => (
              <tr key={s.id} className="border-t border-line">
                <td className="h-12 px-3">
                  <span className="block text-ink">{s.name}</span>
                  <span className="block text-ink-muted">{s.email}</span>
                </td>
                <td className="h-12 px-3">{ROLE_LABEL[s.role]}</td>
                <td className="h-12 px-3 capitalize">{s.status.toLowerCase()}</td>
                <td className="h-12 px-3 text-right">
                  {s.status === 'ACTIVE' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!detail.institution.isActive || impersonate.isPending}
                      onClick={() => act(s.id)}
                      aria-label={`Act as ${s.name}`}
                    >
                      Act as
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="type-body-dense text-ink-muted">
        Acting as someone lasts at most 30 minutes, cannot change their password, 2FA or sessions,
        and every request is recorded in the audit log.
      </p>
    </div>
  );
}

export function InstitutionDetail({ id }: { id: string }) {
  const detail = useInstitutionDetail(id);

  if (detail.isPending) {
    return (
      <div className="flex flex-col gap-3" aria-busy>
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (detail.isError) {
    return (
      <ErrorState
        title="This institution could not be loaded"
        description={errorMessage(detail.error)}
        action={
          <Button variant="secondary" onClick={() => void detail.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }

  const { institution } = detail.data;
  return (
    <div className="flex max-w-4xl flex-col gap-10">
      <header className="flex flex-col gap-2">
        <h1 className="type-headline text-ink">{institution.name}</h1>
        <p className="flex flex-wrap items-center gap-2 type-body text-ink-muted">
          <span className="font-mono">{institution.slug}</span>·
          <span>{institution.plan?.name ?? 'No plan'}</span>·
          <span>
            {institution.subscriptionStatus ? STATUS_LABEL[institution.subscriptionStatus] : 'None'}
          </span>
          {institution.trialEndsAt && (
            <span>· trial until {format(new Date(institution.trialEndsAt), 'd MMM yyyy')}</span>
          )}
          {!institution.isActive && <Tag>Suspended</Tag>}
        </p>
      </header>

      <section aria-labelledby="staff" className="flex flex-col gap-3">
        <h2 id="staff" className="type-title text-ink">
          Staff
        </h2>
        <Staff detail={detail.data} />
      </section>

      <section aria-labelledby="plan" className="flex flex-col gap-3">
        <h2 id="plan" className="type-title text-ink">
          Plan
        </h2>
        <PlanOverride detail={detail.data} />
      </section>

      <section aria-labelledby="access" className="flex flex-col gap-3">
        <h2 id="access" className="type-title text-ink">
          Access
        </h2>
        <Suspension detail={detail.data} />
      </section>
    </div>
  );
}
