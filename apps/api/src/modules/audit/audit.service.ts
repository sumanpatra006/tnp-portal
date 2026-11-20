import { forTenant, unscopedPrisma, type Prisma, type TenantPrisma } from '@tnp/db';
import type { AuditEntryDto, AuditQuery } from '@tnp/shared';
import { createAuditRepository } from './audit.repository.js';

export type AuditEntry = {
  /** Null only for platform-level events (the platform admin, an unknown institution). */
  institutionId: string | null;
  actorId: string | null;
  /** `<area>.<verb>`, e.g. `user.suspend`, `auth.login_failed`. */
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  ip?: string;
};

const SECRET_KEYS = new Set(['passwordHash', 'totpSecret', 'tokenHash']);

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date);

/** Drops secret fields at any depth. */
const scrub = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(scrub);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !SECRET_KEYS.has(key))
      .map(([key, v]) => [key, scrub(v)]),
  );
};

const toJson = (value: unknown) =>
  value === undefined
    ? undefined
    : (JSON.parse(JSON.stringify(scrub(value))) as Prisma.InputJsonValue);

/** The row to store for an entry, with secrets removed. */
export const auditRecord = (entry: AuditEntry): Prisma.AuditLogUncheckedCreateInput => ({
  institutionId: entry.institutionId,
  actorId: entry.actorId,
  action: entry.action,
  entityType: entry.entityType,
  entityId: entry.entityId,
  before: toJson(entry.before),
  after: toJson(entry.after),
  ip: entry.ip,
});

// Same client type as a tenant client, without scoping: platform events only.
const platformDb = unscopedPrisma.$extends({});

const toDto = (row: {
  id: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before: unknown;
  after: unknown;
  ip: string | null;
  createdAt: Date;
}): AuditEntryDto => ({ ...row, createdAt: row.createdAt.toISOString() });

export function createAuditService() {
  return {
    /** Writes one entry through the institution's tenant client. */
    log: async (entry: AuditEntry) => {
      const db = entry.institutionId ? forTenant(entry.institutionId) : platformDb;
      await createAuditRepository(db).create(auditRecord(entry));
    },

    /**
     * The row for an entry, for a repository to write inside its own transaction so the audit
     * and the change it records commit together.
     */
    record: auditRecord,

    async list(db: TenantPrisma, { from, to, ...query }: AuditQuery) {
      const rows = await createAuditRepository(db).list({
        ...query,
        from: from ? new Date(from) : undefined,
        to: to ? new Date(to) : undefined,
      });
      const page = rows.slice(0, query.limit);
      return {
        data: page.map(toDto),
        nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      };
    },
  };
}

export type AuditService = ReturnType<typeof createAuditService>;
