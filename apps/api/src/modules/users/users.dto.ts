import type { Role, UserSummary } from '@tnp/shared';

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: UserSummary['status'];
  lastLoginAt: Date | null;
  createdAt: Date;
};

export const toUserSummary = (u: UserRow): UserSummary => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  status: u.status,
  lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
  createdAt: u.createdAt.toISOString(),
});
