import type { Metadata } from 'next';
import { InstitutionDetail } from '@/features/platform/components/institution-detail';

export const metadata: Metadata = { title: 'Institution' };

export default async function InstitutionPage({ params }: { params: Promise<{ id: string }> }) {
  return <InstitutionDetail id={(await params).id} />;
}
