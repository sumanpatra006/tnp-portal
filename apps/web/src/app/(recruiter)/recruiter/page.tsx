import type { Metadata } from 'next';
import { DrivesList } from '@/features/recruiter/components/drives-list';

export const metadata: Metadata = { title: 'Home' };

export default function RecruiterPage() {
  return <DrivesList heading="Your drives" />;
}
