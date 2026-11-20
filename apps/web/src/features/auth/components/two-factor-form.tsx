'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { twoFactorCodeSchema } from '@tnp/shared';
import { Button, Field, Input } from '@tnp/ui';
import { ShieldCheckIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useTwoFactorChallenge } from '../api';
import { applyServerError } from '../errors';
import { afterSignIn } from '../routes';
import { clearChallenge, readChallenge } from '../two-factor-challenge';
import { FormAlert } from './form-alert';

const schema = z.object({ code: twoFactorCodeSchema });
type CodeForm = z.infer<typeof schema>;

export function TwoFactorFormView() {
  const router = useRouter();
  const answer = useTwoFactorChallenge();
  const [challenge, setChallenge] = useState<ReturnType<typeof readChallenge> | null>(null);
  const [alert, setAlert] = useState<string>();
  const form = useForm<CodeForm>({ resolver: zodResolver(schema), defaultValues: { code: '' } });

  // Session storage exists only in the browser, so read it after mount.
  useEffect(() => setChallenge(readChallenge()), []);

  if (challenge === null) return null;
  if (!challenge) {
    return (
      <FormAlert>
        This sign-in has expired.{' '}
        <Link href="/login" className="underline">
          Sign in again
        </Link>
        .
      </FormAlert>
    );
  }

  const onSubmit = form.handleSubmit(async ({ code }) => {
    setAlert(undefined);
    try {
      const user = await answer.mutateAsync({ challengeId: challenge.challengeId, code });
      clearChallenge();
      router.replace(afterSignIn(user, challenge.next));
    } catch (error) {
      setAlert(applyServerError(error, form.setError, ['code']));
    }
  });

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-5">
      {alert && <FormAlert>{alert}</FormAlert>}
      <Field
        label="Code"
        hint="The 6-digit code from your authenticator app, or one of your recovery codes."
        error={
          form.formState.errors.code && 'Enter a 6-digit code or a recovery code (xxxxx-xxxxx).'
        }
      >
        <Input
          {...form.register('code')}
          autoComplete="one-time-code"
          autoCapitalize="none"
          spellCheck={false}
          className="type-figure tracking-widest"
        />
      </Field>
      <Button type="submit" icon={ShieldCheckIcon} loading={form.formState.isSubmitting}>
        Verify and sign in
      </Button>
    </form>
  );
}
