import type { Role as PrismaRole } from '@prisma/client';
import type { Role as SharedRole } from '@tnp/shared';

// Compile-time guard: the Prisma Role enum and @tnp/shared ROLES must list the same roles.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const rolesInSync: Same<PrismaRole, SharedRole> = true;
void rolesInSync;
