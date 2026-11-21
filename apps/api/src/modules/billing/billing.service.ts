import { accessMode, can, planLimitsSchema, type Feature } from '@tnp/shared';
import type { BillingRepository } from './billing.repository.js';

export function createBillingService({
  repo,
  now = () => new Date(),
}: {
  repo: BillingRepository;
  now?: () => Date;
}) {
  const load = async (institutionId: string) => {
    const row = await repo.subscription(institutionId);
    // Unreadable limits grant nothing, rather than everything.
    const limits = planLimitsSchema.safeParse(row?.plan.limits);
    return { subscription: row, limits: limits.success ? limits.data : null };
  };

  return {
    /** Read-only institutions keep their data visible but cannot change anything. */
    async isReadOnly(institutionId: string) {
      const { subscription } = await load(institutionId);
      return accessMode(subscription, now()) === 'read_only';
    },

    async can(institutionId: string, feature: Feature) {
      const { subscription, limits } = await load(institutionId);
      return can(subscription, limits, feature, now());
    },
  };
}

export type BillingService = ReturnType<typeof createBillingService>;
