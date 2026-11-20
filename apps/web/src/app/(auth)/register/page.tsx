import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { RegisterFormView } from '@/features/auth/components/register-form';

export const metadata: Metadata = { title: 'Student registration' };

export default function RegisterPage() {
  return (
    <AuthShell
      title="Student registration"
      description="Your details must match the list your T&P cell uploaded."
      footer={
        <p className="text-ink-muted">
          Already registered?{' '}
          <Link href="/login" className="text-ink underline underline-offset-4">
            Sign in
          </Link>
        </p>
      }
    >
      <RegisterFormView />
    </AuthShell>
  );
}
