import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { LoginFormView } from '@/features/auth/components/login-form';

export const metadata: Metadata = { title: 'Sign in' };

export default function LoginPage() {
  return (
    <AuthShell
      title="Sign in"
      footer={
        <>
          <Link href="/forgot-password" className="text-ink underline underline-offset-4">
            Forgot your password?
          </Link>
          <p className="text-ink-muted">
            Student without an account?{' '}
            <Link href="/register" className="text-ink underline underline-offset-4">
              Register
            </Link>
          </p>
        </>
      }
    >
      <Suspense>
        <LoginFormView />
      </Suspense>
    </AuthShell>
  );
}
