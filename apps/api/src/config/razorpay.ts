import { createHmac, timingSafeEqual } from 'node:crypto';

const API = 'https://api.razorpay.com/v1';
/**
 * Razorpay needs a fixed number of billing cycles per subscription.
 * TODO(pricing): 10 cycles is a placeholder until the billing period is decided.
 */
const TOTAL_COUNT = 10;

export type Razorpay = {
  /** Null when no keys are set: billing is off in this environment. */
  createSubscription:
    | ((planId: string, notes: Record<string, string>) => Promise<{ id: string; shortUrl: string }>)
    | null;
  webhookSecret: string | null;
};

/** Razorpay's REST API over fetch: one call, so no SDK. */
export function createRazorpay(env: {
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
}): Razorpay {
  const { RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: keySecret } = env;
  return {
    webhookSecret: env.RAZORPAY_WEBHOOK_SECRET ?? null,
    createSubscription:
      keyId && keySecret
        ? async (planId, notes) => {
            const res = await fetch(`${API}/subscriptions`, {
              method: 'POST',
              headers: {
                authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
                'content-type': 'application/json',
              },
              body: JSON.stringify({
                plan_id: planId,
                total_count: TOTAL_COUNT,
                customer_notify: 1,
                notes,
              }),
              signal: AbortSignal.timeout(10_000),
            });
            if (!res.ok) throw new Error(`Razorpay answered ${res.status}`);
            const body = (await res.json()) as { id: string; short_url: string };
            return { id: body.id, shortUrl: body.short_url };
          }
        : null,
  };
}

/** Razorpay signs the exact raw body with HMAC-SHA256 and the webhook secret, in hex. */
export function verifyWebhookSignature(rawBody: Buffer, signature: string, secret: string) {
  const expected = Buffer.from(createHmac('sha256', secret).update(rawBody).digest('hex'));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
