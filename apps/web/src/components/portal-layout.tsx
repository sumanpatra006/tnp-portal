import { SIDEBAR_COOKIE } from '@tnp/ui/lib/shell';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { canEnter, ROLE_HOME, SECURITY_SETTINGS } from '@/features/auth/routes';
import { readSession } from '@/lib/session';
import type { Portal } from './portal-nav';
import { PortalShell } from './portal-shell';
import { SessionRefresh } from './session-refresh';

/**
 * Server layout for a portal: checks the signed-in user's role (middleware does too) and reads
 * the sidebar cookie so the first paint has the right width.
 */
export async function PortalLayout({ portal, children }: { portal: Portal; children: ReactNode }) {
  const session = await readSession();
  if (session.status === 'setup-required') redirect(SECURITY_SETTINGS);
  if (session.status === 'expired') return <SessionRefresh />;

  const { user } = session;
  if (!canEnter(user.role, `/${portal}`)) redirect(ROLE_HOME[user.role]);

  const collapsed = (await cookies()).get(SIDEBAR_COOKIE)?.value === 'collapsed';
  return (
    <PortalShell portal={portal} user={user} defaultCollapsed={collapsed}>
      {children}
    </PortalShell>
  );
}
