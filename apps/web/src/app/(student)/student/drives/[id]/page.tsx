import type { Metadata } from 'next';
import { DriveDetail } from '@/features/drives/student/drive-detail';

export const metadata: Metadata = { title: 'Drive' };

export default async function StudentDrivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DriveDetail id={id} />;
}
