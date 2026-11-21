'use client';

import type { UpdateProfileInput } from '@tnp/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '@/features/auth/errors';
import { ApiError } from '@/lib/api';
import { useUpdateProfile } from './api';

export type SaveState = 'idle' | 'waiting' | 'saving' | 'saved' | 'error' | 'offline';
type Field = keyof UpdateProfileInput;

export const AUTOSAVE_DELAY_MS = 800;

const isFieldErrors = (v: unknown): v is { path: string; message: string }[] =>
  Array.isArray(v) && v.every((d) => typeof (d as { path?: unknown }).path === 'string');

/**
 * Saves profile fields as the student types: 800 ms after the last change, or at once on blur.
 * Changes made offline are kept and sent when the connection returns (or on Retry).
 */
export function useAutosave() {
  const { mutateAsync } = useUpdateProfile();
  const pending = useRef<UpdateProfileInput>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [state, setState] = useState<SaveState>('idle');
  const [message, setMessage] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const body = pending.current;
    if (Object.keys(body).length === 0) return;
    pending.current = {};
    setState('saving');
    try {
      await mutateAsync(body);
      setState(Object.keys(pending.current).length > 0 ? 'waiting' : 'saved');
      setMessage(undefined);
    } catch (error) {
      if (error instanceof TypeError) {
        // Network down: keep the edits (newer ones win) and send them later.
        pending.current = { ...body, ...pending.current };
        setState('offline');
        return;
      }
      const details = error instanceof ApiError ? error.details : undefined;
      if (isFieldErrors(details)) {
        setFieldErrors((current) => ({
          ...current,
          ...Object.fromEntries(details.map((d) => [d.path, d.message])),
        }));
      }
      setMessage(error instanceof ApiError ? error.message : errorMessage(error));
      setState('error');
    }
  }, [mutateAsync]);

  const queue = useCallback(
    <F extends Field>(field: F, value: UpdateProfileInput[F]) => {
      pending.current = { ...pending.current, [field]: value };
      setFieldErrors(({ [field]: _, ...rest }) => rest);
      setState('waiting');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), AUTOSAVE_DELAY_MS);
    },
    [flush],
  );

  useEffect(() => {
    const now = () => void flush();
    window.addEventListener('online', now);
    // Leaving the page (or this screen) sends what is waiting instead of dropping it.
    window.addEventListener('pagehide', now);
    return () => {
      window.removeEventListener('online', now);
      window.removeEventListener('pagehide', now);
      now();
    };
  }, [flush]);

  return { state, message, fieldErrors, queue, flush, retry: flush };
}

export type Autosave = ReturnType<typeof useAutosave>;
