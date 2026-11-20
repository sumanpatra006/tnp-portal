import { SIDEBAR_COOKIE } from '@tnp/ui/lib/shell';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import type { Portal } from './portal-nav';
import { PortalShell } from './portal-shell';

/** Server layout for a portal: reads the sidebar cookie so the first paint has the right width. */
export async function PortalLayout({ portal, children }: { portal: Portal; children: ReactNode }) {
  const collapsed = (await cookies()).get(SIDEBAR_COOKIE)?.value === 'collapsed';
  return (
    <PortalShell portal={portal} defaultCollapsed={collapsed}>
      {children}
    </PortalShell>
  );
}
