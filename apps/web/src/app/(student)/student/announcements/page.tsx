import type { Metadata } from 'next';
import { AnnouncementsPageBody } from '@/features/announcements/components/student-home';

export const metadata: Metadata = { title: 'Announcements' };

export default function StudentAnnouncementsPage() {
  return <AnnouncementsPageBody />;
}
