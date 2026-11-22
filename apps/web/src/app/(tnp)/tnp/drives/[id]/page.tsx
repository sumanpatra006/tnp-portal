import type { Metadata } from 'next';
import { DriveOverview } from '@/features/drives/components/drive-overview';

export const metadata: Metadata = { title: 'Drive' };

export default async function DrivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DriveOverview id={id} />;
}
