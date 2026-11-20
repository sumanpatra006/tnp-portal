import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { VerifyEmailView } from '@/features/auth/components/verify-email';

export const metadata: Metadata = { title: 'Verify your email', referrer: 'no-referrer' };

export default function VerifyEmailPage() {
  return (
    <AuthShell title="Verify your email">
      <Suspense>
        <VerifyEmailView />
      </Suspense>
    </AuthShell>
  );
}
