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
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { PORTAL_NAV, type Portal } from './portal-nav';

type PortalShellProps = { portal: Portal; defaultCollapsed: boolean; children: ReactNode };

// Placeholder identity until auth (#29, #30) supplies the institution and user.
const SAMPLE_INSTITUTION = { name: 'Demo College' };

function AccountMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="size-11 px-0" aria-label="Account">
          <ArchAvatar name="Guest" size={32} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Not signed in</DropdownMenuLabel>
        <DropdownMenuGroup>
          <DropdownMenuItem asChild>
            <Link href="/login">Sign in</Link>
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PortalShell({ portal, defaultCollapsed, children }: PortalShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  return (
    <AppShell
      institution={SAMPLE_INSTITUTION}
      nav={PORTAL_NAV[portal]}
      currentPath={pathname}
      linkAs={Link}
      onNavigate={(href) => router.push(href)}
      defaultCollapsed={defaultCollapsed}
      userMenu={<AccountMenu />}
    >
      {children}
    </AppShell>
  );
}
