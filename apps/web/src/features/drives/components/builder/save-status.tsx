'use client';

import { Button } from '@tnp/ui';
import { CircleAlertIcon, CircleCheckIcon, CloudOffIcon, LoaderCircleIcon } from 'lucide-react';

export type SaveState = 'idle' | 'waiting' | 'saving' | 'saved' | 'invalid' | 'error' | 'offline';

/** Saving / saved / not saved, announced politely; failures offer Retry. */
export function DriveSaveStatus({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  return (
    <div
      className="flex min-h-9 items-center gap-2 type-body-dense"
      role="status"
      aria-live="polite"
    >
      {(state === 'waiting' || state === 'saving') && (
        <>
          <LoaderCircleIcon
            aria-hidden
            className="size-4 animate-spin text-ink-muted motion-reduce:animate-none"
          />
          <span className="text-ink-muted">Saving…</span>
        </>
      )}
      {(state === 'saved' || state === 'idle') && (
        <>
          <CircleCheckIcon aria-hidden className="size-4 text-success" />
          <span className="text-ink-muted">Draft saved</span>
        </>
      )}
      {state === 'invalid' && (
        <>
          <CircleAlertIcon aria-hidden className="size-4 text-danger" />
          <span className="text-danger">Not saved. Fix the marked fields.</span>
        </>
      )}
      {state === 'offline' && (
        <>
          <CloudOffIcon aria-hidden className="size-4 text-ink-muted" />
          <span className="text-ink">You are offline. Changes save when you reconnect.</span>
        </>
      )}
      {state === 'error' && (
        <>
          <CircleAlertIcon aria-hidden className="size-4 text-danger" />
          <span className="text-danger">Not saved.</span>
        </>
      )}
      {(state === 'error' || state === 'offline') && (
        <Button size="sm" variant="ghost" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
