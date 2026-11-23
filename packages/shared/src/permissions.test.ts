import { describe, expect, it } from 'vitest';
import {
  hasPermission,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  ROLES,
  type Permission,
} from './permissions.js';

const expected: Record<(typeof ROLES)[number], Permission[]> = {
  SUPER_ADMIN: ['institution:manage', 'audit:read', 'platform:manage'],
  COLLEGE_ADMIN: [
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
  ],
  TNP_OFFICER: [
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
  ],
  TNP_STAFF: [
    'student:read',
    'student:verify',
    'drive:create',
    'drive:manage',
    'application:manage',
    'email:send',
  ],
  STUDENT: ['profile:self', 'application:self', 'notification:self'],
  RECRUITER: ['recruiter:drive'],
};

describe('ROLE_PERMISSIONS', () => {
  it.each(ROLES)('%s has exactly the expected permissions', (role) => {
    expect([...ROLE_PERMISSIONS[role]].sort()).toEqual([...expected[role]].sort());
  });

  it('only grants known permissions', () => {
    for (const set of Object.values(ROLE_PERMISSIONS)) {
      for (const p of set) expect(PERMISSIONS).toContain(p);
    }
  });
});

describe('hasPermission', () => {
  it('denies students staff actions', () => {
    expect(hasPermission('STUDENT', 'drive:create')).toBe(false);
    expect(hasPermission('STUDENT', 'student:verify')).toBe(false);
  });

  it('keeps self-service permissions away from staff', () => {
    expect(hasPermission('TNP_OFFICER', 'application:self')).toBe(false);
  });

  it('reserves offers, exports and audit for officers and above', () => {
    expect(hasPermission('TNP_STAFF', 'offer:manage')).toBe(false);
    expect(hasPermission('TNP_STAFF', 'export:create')).toBe(false);
    expect(hasPermission('TNP_OFFICER', 'offer:manage')).toBe(true);
  });

  it('confines recruiters to their drives', () => {
    expect(hasPermission('RECRUITER', 'recruiter:drive')).toBe(true);
    expect(hasPermission('RECRUITER', 'student:read')).toBe(false);
  });
});
