import type { Metadata } from 'next';
import { AcceptInviteFormView } from '@/features/auth/components/accept-invite-form';
import { AuthShell } from '@/features/auth/components/auth-shell';

export const metadata: Metadata = { title: 'Accept your invite', referrer: 'no-referrer' };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <AuthShell title="Accept your invite">
      <AcceptInviteFormView token={token} />
    </AuthShell>
  );
}
