import { createHmac, randomUUID } from 'node:crypto';
import type { DeliveryEvent } from '@tnp/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTestApp, errorCode, RESEND_WEBHOOK_SECRET } from '../../test/harness.js';
import { verifySvixSignature } from './svix.js';

const { app, emailJobs } = createTestApp();

const sign = (id: string, timestamp: string, body: string, secret = RESEND_WEBHOOK_SECRET) =>
  `v1,${createHmac('sha256', Buffer.from(secret.replace('whsec_', ''), 'base64'))
    .update(`${id}.${timestamp}.${body}`)
    .digest('base64')}`;

const nowSeconds = () => String(Math.floor(Date.now() / 1000));

/** Resend's request: raw JSON with Svix headers, no cookies or CSRF token. */
function deliver(body: string, opts: { id?: string; timestamp?: string; signature?: string } = {}) {
  const id = opts.id ?? `msg_${randomUUID()}`;
  const timestamp = opts.timestamp ?? nowSeconds();
  return request(app)
    .post('/api/v1/webhooks/resend')
    .set('content-type', 'application/json')
    .set('svix-id', id)
    .set('svix-timestamp', timestamp)
    .set('svix-signature', opts.signature ?? sign(id, timestamp, body))
    .send(body);
}

const report = (type: string, email = `${randomUUID()}@college.test`) =>
  JSON.stringify({
    type,
    data: { email_id: `re_${randomUUID()}`, to: [email], subject: 'Offer from Acme' },
  });

const jobFor = (id: string) => emailJobs.find((j) => j.jobId === `resend-${id}`);

describe('POST /webhooks/resend', () => {
  it('queues a delivered report once for the worker, even when Resend sends it again', async () => {
    const body = report('email.delivered');
    const id = `msg_${randomUUID()}`;
    expect((await deliver(body, { id })).status).toBe(200);
    expect((await deliver(body, { id })).status).toBe(200);

    const job = jobFor(id);
    expect(job?.name).toBe('delivery');
    expect(job?.payload as DeliveryEvent).toMatchObject({
      outcome: 'DELIVERED',
      subject: 'Offer from Acme',
    });
    expect(emailJobs.filter((j) => j.jobId === `resend-${id}`)).toHaveLength(1);
  });

  it('queues a bounce', async () => {
    const id = `msg_${randomUUID()}`;
    expect((await deliver(report('email.bounced'), { id })).status).toBe(200);
    expect((jobFor(id)?.payload as DeliveryEvent).outcome).toBe('BOUNCED');
  });

  it('acknowledges other events without queueing them', async () => {
    const id = `msg_${randomUUID()}`;
    expect((await deliver(report('email.sent'), { id })).status).toBe(200);
    expect(jobFor(id)).toBeUndefined();
  });

  it('refuses a wrong, missing or stale signature and queues nothing', async () => {
    const body = report('email.delivered');
    const wrong = await deliver(body, { signature: 'v1,AAAA' });
    expect(wrong.status).toBe(400);
    expect(errorCode(wrong)).toBe('WEBHOOK_SIGNATURE_INVALID');

    const id = `msg_${randomUUID()}`;
    const other = sign(
      id,
      nowSeconds(),
      body,
      `whsec_${Buffer.from('another-key').toString('base64')}`,
    );
    expect((await deliver(body, { id, signature: other })).status).toBe(400);

    const oldTimestamp = String(Math.floor(Date.now() / 1000) - 3600);
    const stale = await deliver(body, {
      id,
      timestamp: oldTimestamp,
      signature: sign(id, oldTimestamp, body),
    });
    expect(stale.status).toBe(400);

    const bare = await request(app)
      .post('/api/v1/webhooks/resend')
      .set('content-type', 'application/json')
      .send(body);
    expect(bare.status).toBe(400);
    expect(jobFor(id)).toBeUndefined();
  });

  it('refuses a body changed after signing', async () => {
    const id = `msg_${randomUUID()}`;
    const timestamp = nowSeconds();
    const signature = sign(id, timestamp, report('email.delivered'));
    const res = await deliver(report('email.bounced'), { id, timestamp, signature });
    expect(res.status).toBe(400);
    expect(jobFor(id)).toBeUndefined();
  });
});

describe('verifySvixSignature', () => {
  const secret = RESEND_WEBHOOK_SECRET;
  const rawBody = Buffer.from('{"a":1}');
  const now = new Date('2026-12-01T10:00:00Z');
  const timestamp = String(now.getTime() / 1000);
  const good = sign('msg_1', timestamp, '{"a":1}');

  it('accepts a valid signature, also among several', () => {
    const input = { rawBody, id: 'msg_1', timestamp, secret, now };
    expect(verifySvixSignature({ ...input, signature: good })).toBe(true);
    expect(verifySvixSignature({ ...input, signature: `v1,AAAA ${good}` })).toBe(true);
  });

  it('rejects other versions, a different id and a time outside five minutes', () => {
    const input = { rawBody, id: 'msg_1', timestamp, secret, now };
    expect(verifySvixSignature({ ...input, signature: good.replace('v1,', 'v2,') })).toBe(false);
    expect(verifySvixSignature({ ...input, id: 'msg_2', signature: good })).toBe(false);
    expect(
      verifySvixSignature({ ...input, signature: good, now: new Date(now.getTime() + 6 * 60_000) }),
    ).toBe(false);
    expect(verifySvixSignature({ ...input, signature: undefined })).toBe(false);
  });
});
