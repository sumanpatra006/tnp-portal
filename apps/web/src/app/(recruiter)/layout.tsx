import type { ReactNode } from 'react';
import { PortalLayout } from '@/components/portal-layout';

export default function RecruiterLayout({ children }: { children: ReactNode }) {
  return <PortalLayout portal="recruiter">{children}</PortalLayout>;
}
