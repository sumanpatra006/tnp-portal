'use client';

import { Button } from '@tnp/ui/components/button';
import { Field } from '@tnp/ui/components/field';
import { Switch } from '@tnp/ui/components/switch';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { readConsent } from '../consent';
import { onOpenConsentSettings, saveConsent, useConsent } from '../use-consent';

/**
 * Asks once, then stays away until the choice expires or the visitor opens it from the footer.
 * Accept, Reject and Settings share one style, so no choice is pushed harder than another.
 */
export function CookieBanner() {
  const consent = useConsent();
  const [settings, setSettings] = useState(false);
  const [reopened, setReopened] = useState(false);
  const [analytics, setAnalytics] = useState(false);

  useEffect(
    () =>
      onOpenConsentSettings(() => {
        setAnalytics(readConsent(document.cookie) === 'granted');
        setReopened(true);
        setSettings(true);
      }),
    [],
  );

  // Unknown on the server; after hydration it shows only while no choice is stored.
  if (consent === undefined || (consent !== null && !reopened)) return null;

  const choose = (granted: boolean) => {
    saveConsent(granted ? 'granted' : 'denied');
    setReopened(false);
    setSettings(false);
  };

  return (
    <section
      aria-labelledby="cookie-banner-title"
      className="dark fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface text-ink"
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
        <div className="flex max-w-measure flex-col gap-1">
          <h2 id="cookie-banner-title" className="type-label">
            Cookies on this website
          </h2>
          <p className="type-body-dense text-ink-muted">
            Some cookies keep the site working. With your permission, we also count page views with
            PostHog. Read the{' '}
            <Link
              href="/legal/cookies"
              className="text-ink underline decoration-warm-highlight decoration-2 underline-offset-[3px]"
            >
              cookie policy
            </Link>
            .
          </p>
          {settings && (
            <div className="mt-3 flex flex-col gap-3">
              <Field orientation="horizontal" label="Needed to work (always on)">
                <Switch checked disabled />
              </Field>
              <Field orientation="horizontal" label="Analytics: count page views">
                <Switch checked={analytics} onCheckedChange={setAnalytics} />
              </Field>
            </div>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2 sm:flex sm:shrink-0">
          {settings ? (
            <Button variant="secondary" className="col-span-3" onClick={() => choose(analytics)}>
              Save choices
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => choose(true)}>
                Accept
              </Button>
              <Button variant="secondary" onClick={() => choose(false)}>
                Reject
              </Button>
              <Button variant="secondary" onClick={() => setSettings(true)}>
                Settings
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
