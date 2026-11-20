import type { AuthUser, Role, Session } from '@tnp/shared';

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: Role;
  institutionId: string | null;
};
type SessionRow = {
  familyId: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: Date;
  tokenHash: string;
};

export const toAuthUser = ({ id, name, email, role, institutionId }: UserRow): AuthUser => ({
  id,
  name,
  email,
  role,
  institutionId,
});

/** The newest token of a family was created at the last refresh, so that is "last used". */
export const toSession = (row: SessionRow, currentHash: string | undefined): Session => ({
  id: row.familyId,
  userAgent: row.userAgent,
  ip: row.ip,
  lastUsedAt: row.createdAt.toISOString(),
  current: row.tokenHash === currentHash,
});
