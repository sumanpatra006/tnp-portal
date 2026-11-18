import type { ReactNode } from 'react';

export default function TnpLayout({ children }: { children: ReactNode }) {
  return <div data-route-group="tnp">{children}</div>;
}
