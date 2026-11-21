/** The visitor's analytics choice; `null` until they make one. */
export type Consent = 'granted' | 'denied';

export const CONSENT_COOKIE = 'cookie_consent';
/** About 6 months, after which the visitor is asked again. */
export const CONSENT_MAX_AGE_SECONDS = 60 * 60 * 24 * 182;

export function readConsent(cookieHeader: string): Consent | null {
  const value = new RegExp(`(?:^|;\\s*)${CONSENT_COOKIE}=([^;]*)`).exec(cookieHeader)?.[1];
  return value === 'granted' || value === 'denied' ? value : null;
}

export function consentCookie(consent: Consent, secure: boolean) {
  return [
    `${CONSENT_COOKIE}=${consent}`,
    'path=/',
    `max-age=${CONSENT_MAX_AGE_SECONDS}`,
    'samesite=lax',
    ...(secure ? ['secure'] : []),
  ].join('; ');
}
