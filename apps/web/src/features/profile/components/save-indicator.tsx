'use client';

import { Button } from '@tnp/ui';
import { CircleAlertIcon, CircleCheckIcon, CloudOffIcon, LoaderCircleIcon } from 'lucide-react';
import type { Autosave } from '../hooks';

/** Saving / saved / not saved, announced politely; failures offer Retry. */
export function SaveIndicator({ autosave }: { autosave: Autosave }) {
  const { state, message, retry } = autosave;
  const failed = state === 'error' || state === 'offline';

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
      {state === 'saved' && (
        <>
          <CircleCheckIcon aria-hidden className="size-4 text-success" />
          <span className="text-ink-muted">All changes saved</span>
        </>
      )}
      {state === 'offline' && (
        <>
          <CloudOffIcon aria-hidden className="size-4 text-ink-muted" />
          <span className="text-ink">You are offline. Changes will save when you reconnect.</span>
        </>
      )}
      {state === 'error' && (
        <>
          <CircleAlertIcon aria-hidden className="size-4 text-danger" />
          <span className="text-danger">Not saved. {message}</span>
        </>
      )}
      {failed && (
        <Button size="sm" variant="ghost" onClick={() => void retry()}>
          Retry
        </Button>
      )}
    </div>
  );
}
