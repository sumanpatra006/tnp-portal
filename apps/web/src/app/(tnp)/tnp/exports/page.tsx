import type { Metadata } from 'next';
import { ExportsScreen } from '@/features/exports/components/exports-screen';

export const metadata: Metadata = { title: 'Exports' };

export default function ExportsPage() {
  return <ExportsScreen />;
}
