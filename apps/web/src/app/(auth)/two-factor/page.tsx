import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { TwoFactorFormView } from '@/features/auth/components/two-factor-form';

export const metadata: Metadata = { title: 'Two-factor sign-in' };

export default function TwoFactorPage() {
  return (
    <AuthShell
      title="Enter your code"
      description="Open your authenticator app to finish signing in."
      footer={
        <Link href="/login" className="text-ink underline underline-offset-4">
          Start again
        </Link>
      }
    >
      <TwoFactorFormView />
    </AuthShell>
  );
}
