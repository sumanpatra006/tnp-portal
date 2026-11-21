'use client';

import type { PostHog } from 'posthog-js';
import { useEffect } from 'react';
import { env } from '@/lib/env';
import { readConsent } from '../consent';
import { useConsent } from '../use-consent';

let posthog: PostHog | undefined;

/**
 * PostHog for the public website. Its code is fetched only after the visitor accepts analytics,
 * and this component lives only in the marketing layout, so app routes never load it.
 */
export function Analytics() {
  const consent = useConsent();

  useEffect(() => {
    const key = env.NEXT_PUBLIC_POSTHOG_KEY;
    if (!key) return;
    if (consent === 'granted') {
      if (posthog) {
        posthog.opt_in_capturing();
        return;
      }
      void import('posthog-js').then(({ default: client }) => {
        // The visitor may have changed their mind while the script loaded.
        if (readConsent(document.cookie) !== 'granted') return;
        client.init(key, {
          api_host: env.NEXT_PUBLIC_POSTHOG_HOST,
          capture_pageview: 'history_change',
          autocapture: false,
          disable_session_recording: true,
          person_profiles: 'identified_only',
        });
        posthog = client;
      });
    } else if (consent === 'denied') {
      posthog?.opt_out_capturing();
    }
  }, [consent]);

  return null;
}
