'use client';

import { Spinner } from '@tnp/ui';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { refreshSession } from '@/lib/api';

const LAST_TRY = 'tnp:session-refresh';

/**
 * Shown when the access token has expired: refreshes the session once, then reloads the page's
 * server data, or sends the user to sign in.
 */
export function SessionRefresh() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const toLogin = () => router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    // A refresh that "worked" a moment ago but still left us here means the session is unusable.
    const last = Number(sessionStorage.getItem(LAST_TRY) ?? 0);
    if (Date.now() - last < 10_000) return toLogin();
    sessionStorage.setItem(LAST_TRY, String(Date.now()));

    void refreshSession().then((ok) => (ok ? router.refresh() : toLogin()));
  }, [router, pathname]);

  return (
    <main id="main" className="flex min-h-dvh items-center justify-center bg-surface">
      <p role="status" className="flex items-center gap-2 type-body text-ink-muted">
        <Spinner /> Restoring your session…
      </p>
    </main>
  );
}
