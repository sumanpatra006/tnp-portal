import type { Metadata } from 'next';
import { ThemeToggle } from '@tnp/ui';
import { BRAND_NAME } from '@/config/brand';
import { ShareView } from '@/features/share/components/share-view';

// A share link is private to whoever holds it: it must never reach a search index or a crawler.
export const metadata: Metadata = {
  title: 'Shared drive',
  robots: { index: false, follow: false, nocache: true },
};

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <div className="min-h-dvh bg-surface">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <span className="type-label text-ink">{BRAND_NAME}</span>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <ShareView token={token} />
      </main>
    </div>
  );
}
