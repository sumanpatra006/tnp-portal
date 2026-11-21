'use client';

import { Button } from '@tnp/ui/components/button';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@tnp/ui/components/sheet';
import { cn } from '@tnp/ui/lib/utils';
import { MenuIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LOGIN_HREF, PRIMARY_NAV, TRIAL_HREF } from '../nav';
import { navLinkClass } from './nav-links';

export function MobileMenu() {
  const pathname = usePathname();
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" className="size-11 px-0 lg:hidden" aria-label="Menu">
          <MenuIcon aria-hidden />
        </Button>
      </SheetTrigger>
      {/* Portalled out of the navy header, so it carries the navy theme itself. */}
      <SheetContent className="dark">
        <SheetTitle>Menu</SheetTitle>
        <SheetDescription className="sr-only">Site pages and sign-in</SheetDescription>
        <nav aria-label="Main">
          <ul className="flex flex-col">
            {PRIMARY_NAV.map(({ href, label }) => (
              <li key={href}>
                <SheetClose asChild>
                  <Link
                    href={href}
                    aria-current={pathname === href ? 'page' : undefined}
                    className={cn(
                      'flex min-h-12 items-center border-b border-line type-body text-ink',
                      navLinkClass,
                    )}
                  >
                    {label}
                  </Link>
                </SheetClose>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-auto flex flex-col gap-2">
          <SheetClose asChild>
            <Button asChild>
              <Link href={TRIAL_HREF}>Start free trial</Link>
            </Button>
          </SheetClose>
          <SheetClose asChild>
            <Button asChild variant="ghost">
              <Link href={LOGIN_HREF}>Log in</Link>
            </Button>
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  );
}
