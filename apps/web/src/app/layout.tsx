import { themeScript } from '@tnp/ui/lib/shell';
import type { Metadata } from 'next';
import { Khand, Public_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import { BRAND_DESCRIPTION, BRAND_NAME } from '@/config/brand';
import { OPEN_GRAPH } from '@/features/marketing/metadata';
import { env } from '@/lib/env';
import './globals.css';
import { Providers } from './providers';

const khand = Khand({
  weight: ['600', '700'],
  subsets: ['latin', 'devanagari'],
  display: 'swap',
  variable: '--font-khand',
});

const publicSans = Public_Sans({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-public-sans',
});

export const metadata: Metadata = {
  metadataBase: new URL(env.NEXT_PUBLIC_SITE_URL),
  title: { default: BRAND_NAME, template: `%s · ${BRAND_NAME}` },
  description: BRAND_DESCRIPTION,
  openGraph: OPEN_GRAPH,
  twitter: { card: 'summary_large_image' },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The theme script adds `light`/`dark` to <html> before hydration.
    <html lang="en" className={`${khand.variable} ${publicSans.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
