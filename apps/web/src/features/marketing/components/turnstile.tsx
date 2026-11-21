'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { env } from '@/lib/env';

type TurnstileApi = {
  render: (
    el: HTMLElement,
    options: {
      sitekey: string;
      theme: 'auto';
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
    },
  ) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/** Cloudflare Turnstile, rendered explicitly. `onToken('')` means the token is gone; a new `resetKey` asks for a fresh one. */
export function Turnstile({
  onToken,
  resetKey,
}: {
  onToken: (token: string) => void;
  resetKey: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string>(undefined);
  const latest = useRef(onToken);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    latest.current = onToken;
  }, [onToken]);

  useEffect(() => {
    const api = window.turnstile;
    if (!ready || !api || !box.current) return;
    const id = api.render(box.current, {
      sitekey: env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
      theme: 'auto',
      callback: (token) => latest.current(token),
      'expired-callback': () => latest.current(''),
      'error-callback': () => latest.current(''),
    });
    widget.current = id;
    return () => api.remove(id);
  }, [ready]);

  useEffect(() => {
    if (resetKey && widget.current) window.turnstile?.reset(widget.current);
  }, [resetKey]);

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setReady(true)}
      />
      {/* Reserves the widget's height so nothing shifts when it appears. */}
      <div ref={box} className="min-h-[65px]" />
    </>
  );
}
