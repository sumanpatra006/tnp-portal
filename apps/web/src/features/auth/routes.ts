import { hasPermission, ROLES, requiresTwoFactor, type AuthUser, type Role } from '@tnp/shared';

/** Where each role lands after signing in. */
export const ROLE_HOME: Record<Role, string> = {
  STUDENT: '/student',
  TNP_STAFF: '/tnp',
  TNP_OFFICER: '/tnp',
  COLLEGE_ADMIN: '/tnp',
  RECRUITER: '/recruiter',
  SUPER_ADMIN: '/platform',
};

export const SECURITY_SETTINGS = '/settings/security';

/** Only same-site paths, never `//host` or `/\host`, so `next` cannot send anyone off-site. */
export function safeNext(next: string | null | undefined) {
  return next && /^\/(?![/\\])/.test(next) ? next : undefined;
}

/** Roles that must use 2FA go to set it up first; everyone else to `next` or their home. */
export function afterSignIn(
  user: Pick<AuthUser, 'role' | 'twoFactorEnabled'>,
  next?: string | null,
) {
  if (requiresTwoFactor(user.role) && !user.twoFactorEnabled) return SECURITY_SETTINGS;
  return safeNext(next) ?? ROLE_HOME[user.role];
}

export const isRole = (value: unknown): value is Role =>
  typeof value === 'string' && (ROLES as readonly string[]).includes(value);

/**
 * A role may enter only the portal its home is in: /student, /tnp, /recruiter or /platform.
 * The setup wizard at /onboarding is for whoever manages the institution.
 */
export function canEnter(role: Role, pathname: string) {
  const portal = `/${pathname.split('/')[1] ?? ''}`;
  if (portal === '/onboarding')
    return hasPermission(role, 'institution:manage') && role !== 'SUPER_ADMIN';
  return ROLE_HOME[role] === portal;
}
