import type { InstitutionSettings } from '@tnp/shared';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { SessionRefresh } from '@/components/session-refresh';
import { canEnter, ROLE_HOME, SECURITY_SETTINGS } from '@/features/auth/routes';
import { Wizard } from '@/features/onboarding/components/wizard';
import { readSession, serverGet } from '@/lib/session';

export const metadata: Metadata = { title: 'Set up your college' };

/** The first-run setup for a college admin; everyone else, and finished colleges, go home. */
export default async function OnboardingPage() {
  const session = await readSession();
  if (session.status === 'setup-required') redirect(SECURITY_SETTINGS);
  if (session.status === 'expired') return <SessionRefresh />;
  const { user } = session;
  if (!canEnter(user.role, '/onboarding')) redirect(ROLE_HOME[user.role]);

  const settings = await serverGet<{ institution: InstitutionSettings }>('/institution');
  if (!settings || settings.institution.onboardingCompleted) redirect(ROLE_HOME[user.role]);

  return (
    <Suspense>
      <Wizard initial={settings.institution} />
    </Suspense>
  );
}
