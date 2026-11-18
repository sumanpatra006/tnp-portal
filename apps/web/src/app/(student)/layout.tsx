import type { ReactNode } from 'react';

export default function StudentLayout({ children }: { children: ReactNode }) {
  return <div data-route-group="student">{children}</div>;
}
