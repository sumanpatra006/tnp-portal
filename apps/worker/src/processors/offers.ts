import { forTenant, unscopedPrisma } from '@tnp/db';
import { OFFER_JOB_NAMES, toOutboxRow } from '@tnp/shared';
import type { Job } from 'bullmq';
import type { Logger } from 'pino';

export const EXPIRE_EVERY_MS = 15 * 60_000;
/** A student is reminded this long before an offer's accept-by time. */
export const REMIND_BEFORE_MS = 24 * 3_600_000;

/**
 * Expires every ISSUED offer past its accept-by time, across colleges, with a history row each,
 * and queues a reminder for those that expire within a day. Each move is guarded on status and
 * time, so running it twice (or alongside a student's answer) changes nothing more; a reminder
 * is added once per offer.
 */
export function createOffersProcessor(deps: { logger: Logger; now?: () => Date }) {
  const now = deps.now ?? (() => new Date());
  return async (job: Job) => {
    if (job.name !== OFFER_JOB_NAMES.expire) {
      deps.logger.warn({ jobName: job.name }, 'unknown offers-queue job');
      return;
    }
    const at = now();
    // A platform job: it only finds which offers are due, then works through each college's client.
    const due = await unscopedPrisma.offer.findMany({
      where: { status: 'ISSUED', acceptBy: { lte: at } },
      select: { id: true, institutionId: true },
    });
    let expired = 0;
    for (const offer of due) {
      const db = forTenant(offer.institutionId);
      await db.$transaction(async (tx) => {
        const { count } = await tx.offer.updateMany({
          where: { id: offer.id, status: 'ISSUED', acceptBy: { lte: at } },
          data: { status: 'EXPIRED' },
        });
        if (count === 0) return;
        await tx.offerEvent.create({
          data: {
            offerId: offer.id,
            event: 'EXPIRE',
            fromStatus: 'ISSUED',
            toStatus: 'EXPIRED',
            actorId: null,
          } as Parameters<typeof tx.offerEvent.create>[0]['data'],
        });
        expired += 1;
      });
    }
    if (expired > 0) deps.logger.info({ expired }, 'offers expired');

    const expiring = await unscopedPrisma.offer.findMany({
      where: {
        status: 'ISSUED',
        acceptBy: { gt: at, lte: new Date(at.getTime() + REMIND_BEFORE_MS) },
      },
      select: { id: true, institutionId: true },
    });
    for (const offer of expiring) {
      // The dedupe key makes this a no-op after the first reminder.
      await forTenant(offer.institutionId).outboxEvent.createMany({
        data: [
          toOutboxRow({
            type: 'OFFER_EXPIRING',
            payload: { offerId: offer.id },
            dedupeKey: `offer-expiring:${offer.id}`,
          }),
        ] as { type: string; payload: object; dedupeKey: string | null; institutionId: string }[],
        skipDuplicates: true,
      });
    }
  };
}
