import type { Metadata } from 'next';
import { InstitutionsTable } from '@/features/platform/components/institutions-table';

export const metadata: Metadata = { title: 'Institutions' };

export default function InstitutionsPage() {
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="type-headline text-ink">Institutions</h1>
        <p className="max-w-measure type-body text-ink-muted">
          Every college on the platform, newest first, with its plan and usage.
        </p>
      </header>
      <InstitutionsTable />
    </div>
  );
}
