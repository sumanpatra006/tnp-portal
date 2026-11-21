import type { ReactNode } from 'react';
import { Analytics } from '@/features/marketing/components/analytics';
import { CookieBanner } from '@/features/marketing/components/cookie-banner';
import { JsonLd } from '@/features/marketing/components/json-ld';
import { SiteFooter } from '@/features/marketing/components/site-footer';
import { SiteHeader } from '@/features/marketing/components/site-header';

export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div data-route-group="marketing" className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-50 bg-warm-highlight px-4 py-2 type-label text-creator-navy focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <SiteFooter />
      <JsonLd />
      <CookieBanner />
      <Analytics />
    </div>
  );
}
