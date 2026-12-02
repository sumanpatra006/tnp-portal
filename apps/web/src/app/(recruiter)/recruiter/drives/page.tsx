import type { Metadata } from 'next';
import { DrivesList } from '@/features/recruiter/components/drives-list';

export const metadata: Metadata = { title: 'Drives' };

export default function RecruiterDrivesPage() {
  return <DrivesList heading="Drives" />;
}
