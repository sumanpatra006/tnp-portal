'use client';

import type { AuthUser } from '@tnp/shared';
import { Button } from '@tnp/ui';
import { LogOutIcon } from 'lucide-react';
import { useState } from 'react';
import { send } from '@/lib/api';

/**
 * Always visible while a super admin acts as this user: who they are acting as, and the way out.
 * Warm highlight with navy text in both themes, never coral.
 */
export function ImpersonationBanner({ user }: { user: AuthUser }) {
  const [ending, setEnding] = useState(false);
  const end = async () => {
    setEnding(true);
    try {
      await send('/auth/impersonation/end', 'POST');
    } finally {
      // A full load drops every query cached as the user.
      window.location.assign('/platform/institutions');
    }
  };

  return (
    <div
      role="status"
      // Edge to edge under the 56px sticky top bar, cancelling the content padding.
      className="sticky top-14 z-30 -mx-4 -mt-4 mb-6 flex flex-wrap items-center justify-between gap-3 bg-warm-highlight px-4 py-2 text-creator-navy lg:-mx-6 lg:-mt-6 lg:px-6"
    >
      <p className="type-body-dense">
        <strong className="font-semibold">Acting as {user.name}</strong> ({user.email},{' '}
        {user.institutionName}) for support. Every action is recorded under {user.impersonatedBy}.
      </p>
      <Button
        size="sm"
        variant="ghost"
        icon={LogOutIcon}
        loading={ending}
        className="text-creator-navy hover:bg-creator-navy/10"
        onClick={() => void end()}
      >
        End session
      </Button>
    </div>
  );
}
