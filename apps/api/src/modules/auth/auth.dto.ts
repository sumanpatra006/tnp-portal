import type { AuthUser, Role, Session } from '@tnp/shared';

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: Role;
  institutionId: string | null;
  totpEnabledAt: Date | null;
  institution?: { name: string } | null;
};
type SessionRow = {
  familyId: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: Date;
  tokenHash: string;
};

export const toAuthUser = (u: UserRow, impersonatedBy: string | null = null): AuthUser => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  institutionId: u.institutionId,
  institutionName: u.institution?.name ?? null,
  twoFactorEnabled: u.totpEnabledAt !== null,
  impersonatedBy,
});

/** The newest token of a family was created at the last refresh, so that is "last used". */
export const toSession = (row: SessionRow, currentHash: string | undefined): Session => ({
  id: row.familyId,
  userAgent: row.userAgent,
  ip: row.ip,
  lastUsedAt: row.createdAt.toISOString(),
  current: row.tokenHash === currentHash,
});
