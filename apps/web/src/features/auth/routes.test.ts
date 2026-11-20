import { describe, expect, it } from 'vitest';
import { afterSignIn, safeNext, SECURITY_SETTINGS } from './routes';

describe('safeNext', () => {
  it.each([
    ['/tnp/drives?x=1', '/tnp/drives?x=1'],
    ['/', '/'],
    ['//evil.example', undefined],
    ['/\\evil.example', undefined],
    ['https://evil.example', undefined],
    ['javascript:alert(1)', undefined],
    ['', undefined],
    [null, undefined],
  ])('%s → %s', (next, expected) => {
    expect(safeNext(next)).toBe(expected);
  });
});

describe('afterSignIn', () => {
  it('sends roles that need 2FA to set it up first', () => {
    expect(afterSignIn({ role: 'TNP_OFFICER', twoFactorEnabled: false }, '/tnp/x')).toBe(
      SECURITY_SETTINGS,
    );
  });

  it('honours a safe next, else the role home', () => {
    expect(afterSignIn({ role: 'TNP_OFFICER', twoFactorEnabled: true }, '/tnp/x')).toBe('/tnp/x');
    expect(afterSignIn({ role: 'STUDENT', twoFactorEnabled: false }, '//evil')).toBe('/student');
    expect(afterSignIn({ role: 'RECRUITER', twoFactorEnabled: false })).toBe('/recruiter');
  });
});
