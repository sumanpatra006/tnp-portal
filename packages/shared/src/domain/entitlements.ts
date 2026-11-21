import { z } from 'zod';

export const SUBSCRIPTION_STATUSES = [
  'TRIALING',
  'ACTIVE',
  'PAST_DUE',
  'READ_ONLY',
  'CANCELLED',
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** Features a plan can include. TODO(pricing): which plan gets which is not decided yet. */
export const FEATURES = ['analytics', 'exports', 'share_links', 'recruiter_portal'] as const;
export type Feature = (typeof FEATURES)[number];

/** TODO(pricing): the plan a free trial runs on is a placeholder. */
export const TRIAL_PLAN_CODE = 'starter';

export const planLimitsSchema = z.object({
  /** Null: no limit. */
  maxStudents: z.number().int().nonnegative().nullable(),
  maxStaff: z.number().int().nonnegative().nullable(),
  maxDrivesPerYear: z.number().int().nonnegative().nullable(),
  features: z.array(z.enum(FEATURES)),
});
export type PlanLimits = z.infer<typeof planLimitsSchema>;
export type CountedLimit = Exclude<keyof PlanLimits, 'features'>;

export type SubscriptionState = {
  status: SubscriptionStatus;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
};

/**
 * What the institution may do now. `full` allows everything its plan has; `read_only` keeps the
 * data visible but allows no changes. A trial past its end and a cancelled subscription past its
 * paid period are read-only; PAST_DUE keeps full access during the grace period.
 */
export function accessMode(
  subscription: SubscriptionState | null,
  now: Date,
): 'full' | 'read_only' {
  if (!subscription) return 'read_only';
  switch (subscription.status) {
    case 'ACTIVE':
    case 'PAST_DUE':
      return 'full';
    case 'TRIALING':
      return subscription.trialEndsAt && subscription.trialEndsAt > now ? 'full' : 'read_only';
    case 'CANCELLED':
      return subscription.currentPeriodEnd && subscription.currentPeriodEnd > now
        ? 'full'
        : 'read_only';
    case 'READ_ONLY':
      return 'read_only';
  }
}

/** Whether the institution may use `feature`: full access, and its plan includes it. */
export function can(
  subscription: SubscriptionState | null,
  plan: Pick<PlanLimits, 'features'> | null,
  feature: Feature,
  now: Date,
): boolean {
  return accessMode(subscription, now) === 'full' && Boolean(plan?.features.includes(feature));
}

/** Whether one more of `limit` fits the plan, given how many exist now. */
export function withinLimit(plan: PlanLimits, limit: CountedLimit, current: number): boolean {
  const max = plan[limit];
  return max === null || current < max;
}
