import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { ResetPasswordFormView } from '@/features/auth/components/reset-password-form';

// The token is in the URL, so never leak it to other sites in the Referer header.
export const metadata: Metadata = { title: 'Choose a new password', referrer: 'no-referrer' };

export default function ResetPasswordPage() {
  return (
    <AuthShell title="Choose a new password">
      <Suspense>
        <ResetPasswordFormView />
      </Suspense>
    </AuthShell>
  );
}
