import { BRAND_DESCRIPTION } from '@/config/brand';
import { pageMetadata } from '@/features/marketing/metadata';

export const metadata = pageMetadata({ path: '/' });

// shortcut: placeholder until the home hero and sections land.
export default function MarketingPage() {
  return (
    <section className="dark bg-surface text-ink">
      <div className="mx-auto max-w-7xl px-4 py-24 sm:px-6">
        <h1 className="max-w-4xl type-display">{BRAND_DESCRIPTION}</h1>
      </div>
    </section>
  );
}
