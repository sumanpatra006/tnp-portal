'use client';

import { Spinner } from '@tnp/ui';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useConfirmEmail } from '../api';
import { errorMessage } from '../errors';
import { FormAlert } from './form-alert';

export function VerifyEmailView() {
  const token = useSearchParams().get('token') ?? '';
  const confirm = useConfirmEmail();
  const sent = useRef(false);

  // The token works once, so send it once even when React runs effects twice in development.
  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    confirm.mutate(token);
  }, [token, confirm]);

  if (!token)
    return <FormAlert>This link is incomplete. Open the link from the email again.</FormAlert>;
  if (confirm.isError) return <FormAlert>{errorMessage(confirm.error)}</FormAlert>;
  if (confirm.isSuccess) {
    return (
      <FormAlert tone="success">
        Your email is verified.{' '}
        <Link href="/login" className="underline">
          Continue
        </Link>
        .
      </FormAlert>
    );
  }
  return (
    <p role="status" className="flex items-center gap-2 type-body text-ink-muted">
      <Spinner /> Verifying your email…
    </p>
  );
}
