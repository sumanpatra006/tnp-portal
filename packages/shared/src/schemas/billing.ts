import { z } from 'zod';
import { SUBSCRIPTION_STATUSES } from '../domain/entitlements.js';

/** Days a college keeps full access after a payment fails, before it turns read-only. */
export const GRACE_DAYS = 7;

export const BILLING_JOB_NAMES = { razorpayEvent: 'razorpay-event', dunning: 'dunning' } as const;

/** What the API puts on the billing queue: the stored, verified webhook event to process. */
export const billingJobPayloadSchema = z.object({ webhookEventId: z.string().min(1) });
export type BillingJobPayload = z.infer<typeof billingJobPayloadSchema>;

export const billingOverviewSchema = z.object({
  subscription: z
    .object({
      status: z.enum(SUBSCRIPTION_STATUSES),
      planCode: z.string(),
      planName: z.string(),
      trialEndsAt: z.iso.datetime().nullable(),
      currentPeriodEnd: z.iso.datetime().nullable(),
      pastDueAt: z.iso.datetime().nullable(),
      readOnly: z.boolean(),
    })
    .nullable(),
  plans: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      /** Whether it can be bought yet: it needs a Razorpay plan, which holds the price. */
      available: z.boolean(),
    }),
  ),
  invoices: z.array(
    z.object({
      id: z.string(),
      amountPaise: z.number().int(),
      currency: z.string(),
      status: z.enum(['DUE', 'PAID', 'FAILED']),
      issuedAt: z.iso.datetime(),
      paidAt: z.iso.datetime().nullable(),
    }),
  ),
});
export type BillingOverview = z.infer<typeof billingOverviewSchema>;

export const checkoutSchema = z.object({ planCode: z.string().trim().min(1).max(40) });
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const checkoutResponseSchema = z.object({
  /** Razorpay's hosted page where the admin authorises the subscription. */
  shortUrl: z.url(),
});
export type CheckoutResponse = z.infer<typeof checkoutResponseSchema>;
