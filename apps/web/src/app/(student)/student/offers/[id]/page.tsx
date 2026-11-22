import type { Metadata } from 'next';
import { OfferDetail } from '@/features/applications/components/offer-detail';

export const metadata: Metadata = { title: 'Offer' };

export default async function OfferPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OfferDetail id={id} />;
}
