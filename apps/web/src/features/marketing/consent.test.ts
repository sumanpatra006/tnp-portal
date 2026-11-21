import { describe, expect, it } from 'vitest';
import { CONSENT_MAX_AGE_SECONDS, consentCookie, readConsent } from './consent';

describe('readConsent', () => {
  it.each([
    ['', null],
    ['theme=dark', null],
    ['cookie_consent=granted', 'granted'],
    ['theme=dark; cookie_consent=denied; sidebar=collapsed', 'denied'],
    ['cookie_consent=maybe', null],
    ['old_cookie_consent=granted', null],
  ])('%j gives %j', (header, expected) => {
    expect(readConsent(header)).toBe(expected);
  });
});

describe('consentCookie', () => {
  it('lasts about six months and round-trips', () => {
    const cookie = consentCookie('granted', true);
    expect(cookie).toContain(`max-age=${CONSENT_MAX_AGE_SECONDS}`);
    expect(CONSENT_MAX_AGE_SECONDS / 86_400).toBeGreaterThanOrEqual(180);
    expect(cookie).toContain('secure');
    expect(readConsent(cookie.split(';')[0] ?? '')).toBe('granted');
  });

  it('is not marked secure on plain http', () => {
    expect(consentCookie('denied', false)).not.toContain('secure');
  });
});
