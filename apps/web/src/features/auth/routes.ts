import { requiresTwoFactor, type AuthUser, type Role } from '@tnp/shared';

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
