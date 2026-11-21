'use client';

import { cn } from '@tnp/ui/lib/utils';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { NavLink } from '../nav';

export const navLinkClass =
  'decoration-warm-highlight decoration-2 underline-offset-[3px] hover:underline aria-[current=page]:underline';

/** Plain text links; the current page is marked for sighted users and screen readers alike. */
export function NavLinks({ links, className }: { links: NavLink[]; className?: string }) {
  const pathname = usePathname();
  return (
    <ul className={className}>
      {links.map(({ href, label }) => (
        <li key={href}>
          <Link
            href={href}
            aria-current={pathname === href ? 'page' : undefined}
            className={cn('inline-flex min-h-11 items-center type-label text-ink', navLinkClass)}
          >
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
