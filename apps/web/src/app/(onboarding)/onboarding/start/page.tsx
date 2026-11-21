import { TRIAL_DAYS } from '@tnp/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { SignupFormView } from '@/features/onboarding/components/signup-form';

export const metadata: Metadata = { title: 'Start your free trial' };

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.slice(0, 200) ?? '';

/** The second half of the hero's trial form, which hands over the college name and email. */
export default async function StartTrialPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return (
    <AuthShell
      title="Start your free trial"
      description={`Set up your college. The trial lasts ${TRIAL_DAYS} days.`}
      footer={
        <p className="text-ink-muted">
          Already set up?{' '}
          <Link href="/login" className="text-ink underline underline-offset-[3px]">
            Sign in
          </Link>
        </p>
      }
    >
      <SignupFormView collegeName={first(params.collegeName)} email={first(params.email)} />
    </AuthShell>
  );
}
