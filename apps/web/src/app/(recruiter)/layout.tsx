import type { ReactNode } from 'react';

export default function RecruiterLayout({ children }: { children: ReactNode }) {
  return <div data-route-group="recruiter">{children}</div>;
}
