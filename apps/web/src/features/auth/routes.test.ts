import { describe, expect, it } from 'vitest';
import { afterSignIn, canEnter, isRole, safeNext, SECURITY_SETTINGS } from './routes';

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

describe('canEnter', () => {
  it.each([
    ['STUDENT', '/student/drives', true],
    ['STUDENT', '/tnp', false],
    ['TNP_STAFF', '/tnp/students', true],
    ['COLLEGE_ADMIN', '/tnp', true],
    ['TNP_OFFICER', '/platform', false],
    ['RECRUITER', '/recruiter/drives/1', true],
    ['RECRUITER', '/recruiterx', false],
    ['SUPER_ADMIN', '/platform', true],
    ['SUPER_ADMIN', '/student', false],
    ['COLLEGE_ADMIN', '/onboarding', true],
    ['TNP_OFFICER', '/onboarding', false],
    ['STUDENT', '/onboarding', false],
    ['SUPER_ADMIN', '/onboarding', false],
  ] as const)('%s at %s → %s', (role, path, expected) => {
    expect(canEnter(role, path)).toBe(expected);
  });

  it('recognises only real roles', () => {
    expect(isRole('STUDENT')).toBe(true);
    expect(isRole('ROOT')).toBe(false);
    expect(isRole(undefined)).toBe(false);
  });
});
