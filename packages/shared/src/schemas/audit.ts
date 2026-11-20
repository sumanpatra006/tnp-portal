import { z } from 'zod';
import { cursorPaginationQuery, idSchema } from './common.js';

export const auditQuerySchema = cursorPaginationQuery.extend({
  entityType: z.string().min(1).max(64).optional(),
  actorId: idSchema.optional(),
  /** Inclusive lower bound, ISO 8601. */
  from: z.iso.datetime().optional(),
  /** Exclusive upper bound, ISO 8601. */
  to: z.iso.datetime().optional(),
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;

export const auditEntrySchema = z.object({
  id: z.string(),
  actorId: z.string().nullable(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string(),
  before: z.unknown().nullable(),
  after: z.unknown().nullable(),
  ip: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type AuditEntryDto = z.infer<typeof auditEntrySchema>;

export const auditPageSchema = z.object({
  data: z.array(auditEntrySchema),
  nextCursor: z.string().nullable(),
});
