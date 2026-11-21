'use client';

import { useSyncExternalStore } from 'react';
import { consentCookie, readConsent, type Consent } from './consent';

const CHANGE = 'consent:change';
const OPEN = 'consent:open-settings';

const subscribe = (onChange: () => void) => {
  window.addEventListener(CHANGE, onChange);
  return () => window.removeEventListener(CHANGE, onChange);
};

/** The stored choice; `undefined` while rendering on the server, where it is unknown. */
export const useConsent = () =>
  useSyncExternalStore<Consent | null | undefined>(
    subscribe,
    () => readConsent(document.cookie),
    () => undefined,
  );

export function saveConsent(consent: Consent) {
  document.cookie = consentCookie(consent, window.location.protocol === 'https:');
  window.dispatchEvent(new Event(CHANGE));
}

export const openConsentSettings = () => window.dispatchEvent(new Event(OPEN));

export function onOpenConsentSettings(handler: () => void) {
  window.addEventListener(OPEN, handler);
  return () => window.removeEventListener(OPEN, handler);
}
