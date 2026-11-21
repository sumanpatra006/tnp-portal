import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CompaniesScreen } from '@/features/companies/components/companies-screen';

export const metadata: Metadata = { title: 'Companies' };

// The search and paging live in the URL (useSearchParams).
export default function CompaniesPage() {
  return (
    <Suspense>
      <CompaniesScreen />
    </Suspense>
  );
}
