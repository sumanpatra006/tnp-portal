import { forTenant } from '@tnp/db';

/** Reads go through the institution's tenant client, so they only see its own subscription. */
export function createBillingRepository() {
  return {
    subscription: (institutionId: string) =>
      forTenant(institutionId).subscription.findFirst({ include: { plan: true } }),
  };
}

export type BillingRepository = ReturnType<typeof createBillingRepository>;
