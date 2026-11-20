import type { ReactNode } from 'react';
import { PortalLayout } from '@/components/portal-layout';

export default function TnpLayout({ children }: { children: ReactNode }) {
  return <PortalLayout portal="tnp">{children}</PortalLayout>;
}
