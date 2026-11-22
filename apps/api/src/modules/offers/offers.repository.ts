import type { OfferStatus, Prisma } from '@tnp/db';
import type { TenantTx } from '../../utils/db.js';

// institutionId is stamped by the tenant client on every create.
const owned = <T>(data: T) => data as T & { institutionId: string };

/** All offer access; pass the transaction client to write inside one. */
export function createOffersRepository(db: TenantTx) {
  return {
    /** The offer with its ISSUE event; one per application (unique). */
    async create(data: Omit<Prisma.OfferUncheckedCreateInput, 'institutionId'>) {
      const offer = await db.offer.create({ data: owned(data) });
      await db.offerEvent.create({
        data: owned({
          offerId: offer.id,
          event: 'ISSUE',
          fromStatus: null,
          toStatus: 'ISSUED' as const,
          actorId: data.issuedById,
        }),
      });
      return offer;
    },

    find: (id: string) => db.offer.findFirst({ where: { id } }),

    forApplications: (applicationIds: string[]) =>
      db.offer.findMany({
        where: { applicationId: { in: applicationIds } },
        orderBy: { createdAt: 'desc' },
      }),

    /**
     * Moves the offer from `from` to `to` with its history row; false when it is no longer in
     * `from`.
     */
    async transition(
      id: string,
      from: OfferStatus,
      to: OfferStatus,
      event: string,
      actorId: string | null,
      extra: Prisma.OfferUncheckedUpdateManyInput = {},
    ) {
      const { count } = await db.offer.updateMany({
        where: { id, status: from },
        data: { ...extra, status: to },
      });
      if (count === 0) return false;
      await db.offerEvent.create({
        data: owned({ offerId: id, event, fromStatus: from, toStatus: to, actorId }),
      });
      return true;
    },

    audit: (row: Prisma.AuditLogUncheckedCreateInput) => db.auditLog.create({ data: row }),
  };
}
