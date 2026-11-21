import { Button } from '@tnp/ui/components/button';
import Link from 'next/link';
import { LOGIN_HREF, PRIMARY_NAV, TRIAL_HREF } from '../nav';
import { BrandMark } from './brand-mark';
import { MobileMenu } from './mobile-menu';
import { NavLinks } from './nav-links';

/** Navy in both themes: marketing is navy-first. */
export function SiteHeader() {
  return (
    <header className="dark border-b border-line bg-surface text-ink">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-8 px-4 sm:px-6">
        <BrandMark />
        <nav aria-label="Main" className="hidden lg:block">
          <NavLinks links={PRIMARY_NAV} className="flex items-center gap-6" />
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Button asChild variant="ghost" className="hidden sm:inline-flex">
            <Link href={LOGIN_HREF}>Log in</Link>
          </Button>
          <Button asChild className="hidden sm:inline-flex">
            <Link href={TRIAL_HREF}>Start free trial</Link>
          </Button>
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}
