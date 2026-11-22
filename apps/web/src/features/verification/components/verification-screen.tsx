'use client';

import { Skeleton } from '@tnp/ui';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

// The queue (table, filters) loads right after the page shell, keeping first load light.
const ProfilesTab = dynamic(() => import('./profiles-tab').then((m) => m.ProfilesTab), {
  loading: () => <Skeleton className="h-96 w-full" />,
});
// Loaded when used: the second tab and the shortcut help dialog.
const ChangeRequestsTab = dynamic(() =>
  import('./change-requests-tab').then((m) => m.ChangeRequestsTab),
);
const ShortcutHelp = dynamic(() => import('./shortcut-help').then((m) => m.ShortcutHelp));

const TABS = [
  { id: 'profiles', label: 'Profiles' },
  { id: 'changes', label: 'Change requests' },
] as const;

export function VerificationScreen() {
  const tab = useSearchParams().get('tab') === 'changes' ? 'changes' : 'profiles';
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // `?` is Shift+/ on most layouts, so only Ctrl/Meta/Alt rule it out.
      if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      event.preventDefault();
      setHelp(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-2">
          <h1 className="type-headline text-ink">Verification</h1>
          <p className="max-w-measure type-body text-ink-muted">
            Check each submitted profile against its documents, then verify it or send it back.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setHelp(true)}
          className="min-h-11 type-body-dense text-ink-muted underline-offset-[3px] hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-ink"
        >
          Press <kbd className="rounded-tag border border-stroke px-1">?</kbd> for keyboard
          shortcuts
        </button>
      </header>
      <nav aria-label="Verification" className="flex gap-1 border-b border-line">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={t.id === 'profiles' ? '/tnp/verification' : '/tnp/verification?tab=changes'}
            aria-current={tab === t.id ? 'page' : undefined}
            className="-mb-px inline-flex min-h-11 items-center border-b-2 border-transparent px-3 type-label text-ink-muted hover:text-ink aria-[current=page]:border-ink aria-[current=page]:text-ink focus-visible:outline-2 focus-visible:outline-ink"
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {tab === 'profiles' ? <ProfilesTab /> : <ChangeRequestsTab />}
      <ShortcutHelp open={help} onOpenChange={setHelp} />
    </div>
  );
}
