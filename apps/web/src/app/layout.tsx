import { themeScript } from '@tnp/ui/lib/shell';
import type { Metadata } from 'next';
import { Khand, Public_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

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
  title: 'TnP Portal',
  description: 'Campus placements, run end to end.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The theme script adds `light`/`dark` to <html> before hydration.
    <html lang="en" className={`${khand.variable} ${publicSans.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
