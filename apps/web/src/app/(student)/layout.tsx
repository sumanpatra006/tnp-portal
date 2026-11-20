import type { ReactNode } from 'react';
import { PortalLayout } from '@/components/portal-layout';

export default function StudentLayout({ children }: { children: ReactNode }) {
  return <PortalLayout portal="student">{children}</PortalLayout>;
}
