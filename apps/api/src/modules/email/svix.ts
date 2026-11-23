import { createHmac, timingSafeEqual } from 'node:crypto';

/** Svix drops a delivery whose timestamp is further than this from now (a replay). */
const TOLERANCE_MS = 5 * 60_000;

/**
 * Checks a Svix-signed webhook, the format Resend uses: HMAC-SHA256 over `id.timestamp.body` with
 * the base64 key after `whsec_`, sent as space-separated `v1,<base64>` values.
 */
export function verifySvixSignature(input: {
  rawBody: Buffer;
  id?: string | undefined;
  timestamp?: string | undefined;
  signature?: string | undefined;
  secret: string;
  now?: Date;
}) {
  const { rawBody, id, timestamp, signature, secret } = input;
  if (!id || !timestamp || !signature) return false;
  const sentAt = Number(timestamp) * 1000;
  const now = (input.now ?? new Date()).getTime();
  if (!Number.isFinite(sentAt) || Math.abs(now - sentAt) > TOLERANCE_MS) return false;

  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.`).update(rawBody).digest();
  return signature.split(' ').some((part) => {
    const [version, value] = part.split(',');
    if (version !== 'v1' || !value) return false;
    const given = Buffer.from(value, 'base64');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
