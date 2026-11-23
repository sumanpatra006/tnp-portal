// Must match the Prisma `Role` enum in @tnp/db.
export const ROLES = [
  'SUPER_ADMIN',
  'COLLEGE_ADMIN',
  'TNP_OFFICER',
  'TNP_STAFF',
  'STUDENT',
  'RECRUITER',
] as const;

export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'institution:manage',
  'staff:manage',
  'department:manage',
  'policy:manage',
  'student:read',
  'student:verify',
  'drive:create',
  'drive:manage',
  'application:manage',
  'offer:manage',
  'export:create',
  'email:send',
  'sharelink:manage',
  'audit:read',
  'profile:self',
  'application:self',
  'notification:self',
  'recruiter:drive',
  'platform:manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/** Day-to-day placement work: verification, drives, rounds, notifications. */
const TNP_STAFF: readonly Permission[] = [
  'student:read',
  'student:verify',
  'drive:create',
  'drive:manage',
  'application:manage',
  'email:send',
];

/** Everything T&P: staff work plus offers, exports, share links and the audit log. */
const TNP_OFFICER: readonly Permission[] = [
  ...TNP_STAFF,
  'offer:manage',
  'export:create',
  'sharelink:manage',
  'audit:read',
];

/** The college's top role: all T&P work plus staff, departments, policy and settings. */
const COLLEGE_ADMIN: readonly Permission[] = [
  ...TNP_OFFICER,
  'institution:manage',
  'staff:manage',
  'department:manage',
  'policy:manage',
];

export const ROLE_PERMISSIONS: Readonly<Record<Role, ReadonlySet<Permission>>> = {
  SUPER_ADMIN: new Set<Permission>(['institution:manage', 'audit:read', 'platform:manage']),
  COLLEGE_ADMIN: new Set(COLLEGE_ADMIN),
  TNP_OFFICER: new Set(TNP_OFFICER),
  TNP_STAFF: new Set(TNP_STAFF),
  STUDENT: new Set<Permission>(['profile:self', 'application:self', 'notification:self']),
  RECRUITER: new Set<Permission>(['recruiter:drive']),
};

/** Roles that must turn on two-factor sign-in before they can use the app. */
const TWO_FACTOR_ROLES: ReadonlySet<Role> = new Set([
  'SUPER_ADMIN',
  'COLLEGE_ADMIN',
  'TNP_OFFICER',
]);
export const requiresTwoFactor = (role: Role) => TWO_FACTOR_ROLES.has(role);

/** Sent in access tokens as `perms_v`. Bump it whenever ROLE_PERMISSIONS changes. */
export const PERMISSIONS_VERSION = 3;

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}
