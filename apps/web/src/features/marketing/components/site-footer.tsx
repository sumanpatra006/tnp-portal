import { ThemeToggle } from '@tnp/ui/components/theme-toggle';
import Link from 'next/link';
import { BRAND_DESCRIPTION, BRAND_NAME } from '@/config/brand';
import { LEGAL_NAV, LOGIN_HREF, PRIMARY_NAV, TRIAL_HREF, type NavLink } from '../nav';
import { BrandMark } from './brand-mark';
import { CookieSettingsButton } from './cookie-settings-button';

const COLUMNS: { title: string; links: NavLink[] }[] = [
  { title: 'Product', links: PRIMARY_NAV.slice(0, 2) },
  { title: 'Company', links: PRIMARY_NAV.slice(2) },
  {
    title: 'Account',
    links: [
      { href: LOGIN_HREF, label: 'Log in' },
      { href: TRIAL_HREF, label: 'Start free trial' },
    ],
  },
  { title: 'Legal', links: LEGAL_NAV },
];

const link =
  'inline-flex min-h-11 items-center type-body-dense text-ink-muted hover:text-ink hover:underline decoration-warm-highlight decoration-2 underline-offset-[3px]';

/** Navy in both themes, like the header. */
export function SiteFooter() {
  return (
    <footer className="dark border-t border-line bg-surface text-ink">
      <div className="mx-auto grid max-w-7xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12">
        <div className="flex flex-col gap-3 lg:col-span-4">
          <BrandMark />
          <p className="max-w-measure type-body-dense text-ink-muted">{BRAND_DESCRIPTION}</p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:col-span-8">
          {COLUMNS.map(({ title, links }) => (
            <div key={title} className="flex flex-col gap-2">
              <h2 className="type-label text-ink">{title}</h2>
              <ul>
                {links.map(({ href, label }) => (
                  <li key={href}>
                    <Link href={href} className={link}>
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2 sm:px-6">
          <p className="type-body-dense text-ink-muted">
            © {new Date().getFullYear()} {BRAND_NAME}
          </p>
          <div className="flex items-center gap-4">
            <CookieSettingsButton className={link} />
            <ThemeToggle />
          </div>
        </div>
      </div>
    </footer>
  );
}
