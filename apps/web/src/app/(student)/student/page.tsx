import type { Metadata } from 'next';
import { StudentHome } from '@/features/announcements/components/student-home';

export const metadata: Metadata = { title: 'Home' };

export default function StudentPage() {
  return <StudentHome />;
}
