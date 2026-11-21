import type { TenantPrisma } from '@tnp/db';
import type { Role } from '@tnp/shared';

declare global {
  namespace Express {
    interface Request {
      id: string;
      /** Set by `authenticate`. `institutionId` is null only for SUPER_ADMIN. */
      user?: {
        id: string;
        role: Role;
        institutionId: string | null;
        /** Set while a super admin acts as this user: the admin's user id. */
        imp?: string;
      };
      /** Set by `tenantContext`: scoped to the user's institution. */
      db?: TenantPrisma;
    }
  }
}

export {};
