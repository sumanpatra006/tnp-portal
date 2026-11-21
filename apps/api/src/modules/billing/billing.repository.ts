import { forTenant, Prisma, unscopedPrisma } from '@tnp/db';

/**
 * Institution reads go through its tenant client, so they only see its own subscription.
 * Plans are platform reference data, and webhook events arrive before any institution is known,
 * so those two use the unscoped client.
 */
export function createBillingRepository() {
  return {
    subscription: (institutionId: string) =>
      forTenant(institutionId).subscription.findFirst({ include: { plan: true } }),

    invoices: (institutionId: string) =>
      forTenant(institutionId).invoice.findMany({ orderBy: { issuedAt: 'desc' }, take: 50 }),

    plans: () => unscopedPrisma.plan.findMany({ orderBy: { createdAt: 'asc' } }),

    plan: (code: string) => unscopedPrisma.plan.findUnique({ where: { code } }),

    setProviderSubscription: (institutionId: string, providerSubscriptionId: string) =>
      forTenant(institutionId).subscription.updateMany({ data: { providerSubscriptionId } }),

    /** Stores a verified event once; null when its id or exact body was stored before (a replay). */
    async recordWebhookEvent(data: {
      provider: string;
      eventId: string;
      bodyHash: string;
      type: string;
      payload: Prisma.InputJsonValue;
    }) {
      try {
        return await unscopedPrisma.webhookEvent.create({ data, select: { id: true } });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          return null;
        }
        throw err;
      }
    },
  };
}

export type BillingRepository = ReturnType<typeof createBillingRepository>;
