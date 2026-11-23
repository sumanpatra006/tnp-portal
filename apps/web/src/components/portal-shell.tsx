'use client';

import {
  AppShell,
  ArchAvatar,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@tnp/ui';
import type { AuthUser } from '@tnp/shared';
import { LogOutIcon, ShieldCheckIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { SECURITY_SETTINGS } from '@/features/auth/routes';
import { NotificationBell } from '@/features/notifications/components/notification-bell';
import { send } from '@/lib/api';
import { ImpersonationBanner } from './impersonation-banner';
import { PORTAL_NAV, type Portal } from './portal-nav';

/** Toasts load after the page, so screens pay nothing for them on first load. */
function LazyToaster() {
  const [Toaster, setToaster] = useState<ComponentType | null>(null);
  useEffect(() => {
    void import('@tnp/ui/components/toaster').then((m) => setToaster(() => m.Toaster));
  }, []);
  return Toaster ? <Toaster /> : null;
}

type PortalShellProps = {
  portal: Portal;
  user: AuthUser;
  defaultCollapsed: boolean;
  children: ReactNode;
};

async function signOut() {
  try {
    await send('/auth/logout', 'POST');
  } finally {
    // A full load drops every cached query along with the session.
    window.location.assign('/login');
  }
}

function AccountMenu({ user }: { user: AuthUser }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="size-11 px-0" aria-label={`Account: ${user.name}`}>
          <ArchAvatar name={user.name} size={32} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="flex flex-col">
          <span className="type-label text-ink">{user.name}</span>
          <span className="type-body-dense text-ink-muted">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuGroup>
          <DropdownMenuItem asChild>
            <Link href={SECURITY_SETTINGS}>
              <ShieldCheckIcon aria-hidden /> Security
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void signOut()}>
            <LogOutIcon aria-hidden /> Sign out
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PortalShell({ portal, user, defaultCollapsed, children }: PortalShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  return (
    <AppShell
      institution={{ name: user.institutionName ?? 'Platform' }}
      nav={PORTAL_NAV[portal]}
      currentPath={pathname}
      linkAs={Link}
      onNavigate={(href) => router.push(href)}
      defaultCollapsed={defaultCollapsed}
      userMenu={
        portal === 'student' ? (
          <>
            <NotificationBell />
            <AccountMenu user={user} />
          </>
        ) : (
          <AccountMenu user={user} />
        )
      }
    >
      {user.impersonatedBy && <ImpersonationBanner user={user} />}
      {children}
      <LazyToaster />
    </AppShell>
  );
}
