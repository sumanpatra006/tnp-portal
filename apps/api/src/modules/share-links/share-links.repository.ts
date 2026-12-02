import type { Prisma, PrismaClient } from '@tnp/db';
import type { TenantTx } from '../../utils/db.js';

// institutionId is stamped by the tenant client on every create.
const owned = <T>(data: T) => data as T & { institutionId: string };

export type ShareLinkRow = {
  id: string;
  driveId: string;
  maskedFields: string[];
  expiresAt: Date;
  revokedAt: Date | null;
  lastViewedAt: Date | null;
  createdAt: Date;
};

const FIELDS = {
  id: true,
  driveId: true,
  maskedFields: true,
  expiresAt: true,
  revokedAt: true,
  lastViewedAt: true,
  createdAt: true,
} satisfies Prisma.ShareLinkSelect;

/** T&P's share links for a drive. The raw token is never stored, only its SHA-256 hash. */
export function createShareLinksRepository(db: TenantTx) {
  return {
    create: (data: Omit<Prisma.ShareLinkUncheckedCreateInput, 'institutionId'>) =>
      db.shareLink.create({ data: owned(data), select: FIELDS }),

    find: (driveId: string, id: string) =>
      db.shareLink.findFirst({ where: { id, driveId }, select: FIELDS }),

    listForDrive: (driveId: string) =>
      db.shareLink.findMany({
        where: { driveId },
        select: FIELDS,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 100,
      }),

    /** Revokes a link that is still live; 0 rows when it was revoked meanwhile. */
    revoke: (driveId: string, id: string, at: Date) =>
      db.shareLink
        .updateMany({ where: { id, driveId, revokedAt: null }, data: { revokedAt: at } })
        .then((r) => r.count),

    /** Records a view. Unconditional: the caller has already checked the link is usable. */
    touch: (id: string, at: Date) =>
      db.shareLink.updateMany({ where: { id }, data: { lastViewedAt: at } }),

    audit: (row: Prisma.AuditLogUncheckedCreateInput) => db.auditLog.create({ data: row }),
  };
}

export type ShareLinksRepository = ReturnType<typeof createShareLinksRepository>;

/**
 * Resolving a token has no signed-in user and so no tenant yet, which is why this one takes the
 * platform client. It looks a link up by the hash of the token and returns nothing else.
 */
export function createShareTokenRepository(db: PrismaClient) {
  return {
    findByTokenHash: (tokenHash: string) =>
      db.shareLink.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          institutionId: true,
          driveId: true,
          maskedFields: true,
          expiresAt: true,
          revokedAt: true,
        },
      }),
  };
}

export type ShareTokenRepository = ReturnType<typeof createShareTokenRepository>;
