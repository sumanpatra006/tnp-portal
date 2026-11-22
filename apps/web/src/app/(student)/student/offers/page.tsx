import type { Metadata } from 'next';
import { OffersScreen } from '@/features/applications/components/offers-screen';

export const metadata: Metadata = { title: 'Offers' };

export default function OffersPage() {
  return <OffersScreen />;
}
