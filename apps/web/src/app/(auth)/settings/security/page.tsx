import type { Metadata } from 'next';
import { BRAND_NAME } from '@/config/brand';
import { SecuritySettingsView } from '@/features/auth/components/security-settings';

export const metadata: Metadata = { title: 'Security' };

export default function SecuritySettingsPage() {
  return (
    <main id="main" className="mx-auto flex w-full max-w-measure flex-col gap-8 px-4 py-12">
      <header className="flex flex-col gap-2">
        <p className="type-label text-ink-muted uppercase">{BRAND_NAME}</p>
        <h1 className="type-headline text-ink">Security</h1>
      </header>
      <SecuritySettingsView />
    </main>
  );
}
