/** Not tenant-scoped: only platform (super admin) code and infrastructure such as health checks may use it. */
export { prisma as unscopedPrisma } from './client.js';
export { forTenant, TenantScopeError, TENANT_KEY, type TenantPrisma } from './tenant.js';
export * from '@prisma/client';
