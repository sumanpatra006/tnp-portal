import type { Metadata } from 'next';
import { ResumeView } from '@/features/resume/components/resume-view';

export const metadata: Metadata = { title: 'Resume' };

export default function ResumePage() {
  return <ResumeView />;
}
