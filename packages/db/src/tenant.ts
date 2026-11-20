import { Prisma } from '@prisma/client';
import { prisma } from './client.js';

const { models } = Prisma.dmmf.datamodel;
const withField = (field: string) =>
  models.filter((m) => m.fields.some((f) => f.name === field)).map((m) => m.name);

/**
 * Every tenant-owned model and the column that holds its tenant id. Derived from the schema,
 * so a new model with an `institutionId` column is scoped without anyone remembering to add it.
 */
export const TENANT_KEY: Readonly<Record<string, 'id' | 'institutionId'>> = Object.fromEntries([
  ['Institution', 'id'] as const,
  ...withField('institutionId').map((name) => [name, 'institutionId'] as const),
]);

const SOFT_DELETE = new Set(withField('deletedAt'));

const WHERE_OPS = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'delete',
  'deleteMany',
  'upsert',
]);
const CREATE_OPS = new Set(['create', 'createMany', 'createManyAndReturn', 'upsert']);
const DATA_OPS = new Set(['update', 'updateMany', 'updateManyAndReturn']);

export class TenantScopeError extends Error {
  override name = 'TenantScopeError';
}

type Args = Record<string, unknown>;
const isRecord = (v: unknown): v is Args =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Pure: rewrites one operation's args so it can only touch `tenantId`'s rows. */
export function scopeArgs(
  op: string,
  rawArgs: unknown,
  tenantId: string,
  key: 'id' | 'institutionId',
  softDelete: boolean,
): Args {
  if (!WHERE_OPS.has(op) && !CREATE_OPS.has(op)) {
    throw new TenantScopeError(`Operation ${op} is not supported by the tenant-scoped client`);
  }
  if (key === 'id' && CREATE_OPS.has(op)) {
    throw new TenantScopeError('Institutions are created through the platform (unscoped) client');
  }

  const args: Args = isRecord(rawArgs) ? { ...rawArgs } : {};
  const guard = (obj: Args) => {
    const value = obj[key];
    if (value !== undefined && value !== tenantId) {
      throw new TenantScopeError(`${key} does not match the current tenant`);
    }
  };
  // Writes may not move a row to another tenant, by scalar or by relation.
  const guardData = (obj: unknown) => {
    if (!isRecord(obj)) return;
    guard(obj);
    if (key === 'institutionId' && 'institution' in obj) {
      throw new TenantScopeError('institution cannot be set through the tenant-scoped client');
    }
  };
  const stamp = (obj: unknown) => {
    guardData(obj);
    return { ...(isRecord(obj) ? obj : {}), [key]: tenantId };
  };

  if (WHERE_OPS.has(op)) {
    const where = isRecord(args.where) ? args.where : {};
    guard(where);
    args.where = {
      ...where,
      [key]: tenantId,
      ...(softDelete && !('deletedAt' in where) ? { deletedAt: null } : {}),
    };
  }
  if (DATA_OPS.has(op)) guardData(args.data);
  if (op === 'create') args.data = stamp(args.data);
  if (op === 'createMany' || op === 'createManyAndReturn') {
    args.data = Array.isArray(args.data) ? args.data.map(stamp) : stamp(args.data);
  }
  if (op === 'upsert') {
    args.create = stamp(args.create);
    guardData(args.update);
  }
  return args;
}

/**
 * A client that can only read and write rows of one institution, and hides soft-deleted rows.
 * Raw SQL ($queryRaw, $executeRaw) is not scoped.
 */
export function forTenant(institutionId: string) {
  if (!institutionId) throw new TenantScopeError('forTenant needs an institutionId');
  return prisma.$extends({
    name: 'tenant',
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          const key = TENANT_KEY[model];
          if (!key) return query(args);
          return query(scopeArgs(operation, args, institutionId, key, SOFT_DELETE.has(model)));
        },
      },
    },
  });
}

export type TenantPrisma = ReturnType<typeof forTenant>;
