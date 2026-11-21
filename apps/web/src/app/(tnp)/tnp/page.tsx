import type { InstitutionSettings } from '@tnp/shared';
import { redirect } from 'next/navigation';
import { serverGet } from '@/lib/session';

export default async function TnpPage() {
  // Only admins can read the settings; for them an unfinished setup comes first.
  const settings = await serverGet<{ institution: InstitutionSettings }>('/institution');
  if (settings && !settings.institution.onboardingCompleted) redirect('/onboarding');

  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-2xl font-semibold">T&amp;P portal</h1>
      <p>Placeholder for the (tnp) route group.</p>
    </div>
  );
}
