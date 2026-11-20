'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { disableTwoFactorSchema, enableTwoFactorSchema, type AuthUser } from '@tnp/shared';
import { Button, ErrorState, Field, Input, Skeleton, Tag } from '@tnp/ui';
import { BRAND_NAME } from '@/config/brand';
import {
  DownloadIcon,
  LogOutIcon,
  ShieldCheckIcon,
  ShieldOffIcon,
  SmartphoneIcon,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { ApiError } from '@/lib/api';
import {
  useDisableTwoFactor,
  useEnableTwoFactor,
  useMe,
  useRevokeSession,
  useSessions,
  useTwoFactorSetup,
} from '../api';
import { applyServerError, errorMessage } from '../errors';
import { afterSignIn, SECURITY_SETTINGS } from '../routes';
import { FormAlert } from './form-alert';
import { PasswordField } from './password-field';

const lastUsed = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

const codeOf = (error: unknown) => (error instanceof ApiError ? error.code : undefined);

export function SecuritySettingsView() {
  const router = useRouter();
  const me = useMe();
  // Kept here so the codes stay on screen after the cached user flips to "2FA on".
  const [justEnabled, setJustEnabled] = useState<{ user: AuthUser; recoveryCodes: string[] }>();
  const setupRequired = codeOf(me.error) === 'TWO_FACTOR_SETUP_REQUIRED';
  const signedOut = codeOf(me.error) === 'UNAUTHENTICATED';

  useEffect(() => {
    if (signedOut) router.replace(`/login?next=${encodeURIComponent(SECURITY_SETTINGS)}`);
  }, [signedOut, router]);

  if (me.isPending || signedOut) {
    return (
      <div className="flex flex-col gap-3" aria-busy>
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (me.isError && !setupRequired) {
    return (
      <ErrorState
        title="Could not load your security settings"
        description={errorMessage(me.error)}
        action={
          <Button variant="secondary" onClick={() => void me.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-12">
      <section aria-labelledby="two-factor-title" className="flex flex-col gap-4">
        <h2 id="two-factor-title" className="type-title text-ink">
          Two-factor sign-in
        </h2>
        {setupRequired && (
          <FormAlert>Your role needs two-factor sign-in. Turn it on to continue.</FormAlert>
        )}
        {justEnabled ? (
          <RecoveryCodes
            codes={justEnabled.recoveryCodes}
            onDone={() => router.push(afterSignIn(justEnabled.user))}
          />
        ) : me.data?.twoFactorEnabled ? (
          <TurnOff />
        ) : (
          <TurnOn onEnabled={setJustEnabled} />
        )}
      </section>
      {!setupRequired && <Sessions />}
    </div>
  );
}

function TurnOn({
  onEnabled,
}: {
  onEnabled: (result: { user: AuthUser; recoveryCodes: string[] }) => void;
}) {
  const setup = useTwoFactorSetup();
  const enable = useEnableTwoFactor();
  const [alert, setAlert] = useState<string>();
  const form = useForm<z.infer<typeof enableTwoFactorSchema>>({
    resolver: zodResolver(enableTwoFactorSchema),
    defaultValues: { code: '' },
  });

  if (!setup.data) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="max-w-measure type-body text-ink-muted">
          After your password, you will also enter a code from an authenticator app on your phone
          (for example Google Authenticator or Microsoft Authenticator).
        </p>
        {setup.isError && <FormAlert>{errorMessage(setup.error)}</FormAlert>}
        <Button
          variant="secondary"
          icon={SmartphoneIcon}
          loading={setup.isPending}
          onClick={() => setup.mutate()}
        >
          Set up with an app
        </Button>
      </div>
    );
  }

  const secret = new URL(setup.data.otpauthUrl).searchParams.get('secret') ?? '';
  const onSubmit = form.handleSubmit(async ({ code }) => {
    setAlert(undefined);
    try {
      onEnabled(await enable.mutateAsync(code));
    } catch (error) {
      setAlert(applyServerError(error, form.setError, ['code']));
    }
  });

  return (
    <div className="flex flex-col gap-6">
      <ol className="flex list-decimal flex-col gap-2 pl-5 type-body text-ink">
        <li>Open your authenticator app and add an account.</li>
        <li>Scan this code, or type the key below.</li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        {/* A data URL from the API; next/image adds nothing here. */}
        <img
          src={setup.data.qrCode}
          alt="QR code for your authenticator app"
          width={176}
          height={176}
          className="rounded-control border border-line bg-white p-2"
        />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="type-label text-ink-muted">Key</p>
          <code className="type-figure break-all text-ink select-all">{secret}</code>
        </div>
      </div>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-5">
        {alert && <FormAlert>{alert}</FormAlert>}
        <Field
          label="Code from the app"
          error={form.formState.errors.code && 'Enter the 6 digits.'}
        >
          <Input
            {...form.register('code')}
            inputMode="numeric"
            autoComplete="one-time-code"
            className="type-figure tracking-widest"
          />
        </Field>
        <Button type="submit" icon={ShieldCheckIcon} loading={form.formState.isSubmitting}>
          Turn on two-factor sign-in
        </Button>
      </form>
    </div>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const download = () => {
    const blob = new Blob([`${BRAND_NAME} recovery codes\n\n${codes.join('\n')}\n`], {
      type: 'text/plain',
    });
    const href = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), {
      href,
      download: 'tnp-recovery-codes.txt',
    });
    a.click();
    URL.revokeObjectURL(href);
  };

  return (
    <div className="flex flex-col gap-5">
      <FormAlert tone="success">
        Two-factor sign-in is on. Save these recovery codes now: they are shown only once, and each
        signs you in one time if you lose your phone.
      </FormAlert>
      <ol className="grid grid-cols-2 gap-2 type-figure text-ink">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" icon={DownloadIcon} onClick={download}>
          Download codes
        </Button>
        <Button variant="ghost" onClick={onDone}>
          I have saved them
        </Button>
      </div>
    </div>
  );
}

function TurnOff() {
  const disable = useDisableTwoFactor();
  const [alert, setAlert] = useState<string>();
  const form = useForm<z.infer<typeof disableTwoFactorSchema>>({
    resolver: zodResolver(disableTwoFactorSchema),
    defaultValues: { password: '', code: '' },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setAlert(undefined);
    try {
      await disable.mutateAsync(values);
      form.reset();
    } catch (error) {
      setAlert(applyServerError(error, form.setError, ['password', 'code']));
    }
  });

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-5">
      <p className="type-body text-ink-muted">
        It is on. To turn it off, confirm your password and a current code.
      </p>
      {alert && <FormAlert>{alert}</FormAlert>}
      <Field label="Password" error={errors.password?.message}>
        <PasswordField {...form.register('password')} autoComplete="current-password" />
      </Field>
      <Field
        label="Code"
        hint="From your app, or a recovery code."
        error={errors.code && 'Enter a code.'}
      >
        <Input
          {...form.register('code')}
          autoComplete="one-time-code"
          autoCapitalize="none"
          spellCheck={false}
          className="type-figure"
        />
      </Field>
      <div>
        <Button
          type="submit"
          variant="destructive"
          icon={ShieldOffIcon}
          loading={form.formState.isSubmitting}
        >
          Turn off two-factor sign-in
        </Button>
      </div>
    </form>
  );
}

function Sessions() {
  const sessions = useSessions(true);
  const revoke = useRevokeSession();

  return (
    <section aria-labelledby="sessions-title" className="flex flex-col gap-4">
      <h2 id="sessions-title" className="type-title text-ink">
        Where you are signed in
      </h2>
      {sessions.isPending && <Skeleton className="h-16 w-full" />}
      {sessions.isError && <FormAlert>{errorMessage(sessions.error)}</FormAlert>}
      {revoke.isError && <FormAlert>{errorMessage(revoke.error)}</FormAlert>}
      {sessions.data && (
        <ul className="flex flex-col divide-y divide-line border-y border-line">
          {sessions.data.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-4 py-3">
              <div className="flex min-w-0 flex-col gap-1">
                <p className="truncate type-body-dense text-ink" title={s.userAgent ?? undefined}>
                  {s.userAgent ?? 'Unknown device'}
                </p>
                <p className="type-body-dense text-ink-muted">
                  <span className="type-figure">{s.ip ?? 'Unknown IP'}</span> · last used{' '}
                  <time dateTime={s.lastUsedAt}>{lastUsed.format(new Date(s.lastUsedAt))}</time>
                </p>
              </div>
              {s.current ? (
                <Tag className="shrink-0 whitespace-nowrap">This device</Tag>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={LogOutIcon}
                  loading={revoke.isPending && revoke.variables === s.id}
                  onClick={() => revoke.mutate(s.id)}
                  aria-label={`Sign out ${s.userAgent ?? 'this device'}`}
                >
                  Sign out
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
