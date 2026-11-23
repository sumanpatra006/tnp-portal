import { createHmac, randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import type { DeliveryEvent } from '@tnp/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  Browser,
  createTestApp,
  errorCode,
  RESEND_WEBHOOK_SECRET,
  useColleges,
} from '../../test/harness.js';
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

describe('POST /drives/:id/email', () => {
  const { collegeA, collegeB, makeUser } = useColleges();
  const unique = () => randomUUID().slice(0, 8);

  async function setup(college: { id: string; slug: string }) {
    const company = await unscopedPrisma.company.create({
      data: { institutionId: college.id, name: `Acme ${unique()}`, createdById: 't' },
    });
    const contacts = await Promise.all(
      ['Priya', 'Ravi'].map((name) =>
        unscopedPrisma.companyContact.create({
          data: {
            institutionId: college.id,
            companyId: company.id,
            name,
            email: `${name.toLowerCase()}.${unique()}@acme.test`,
          },
        }),
      ),
    );
    const drive = await unscopedPrisma.drive.create({
      data: {
        institutionId: college.id,
        companyId: company.id,
        title: `Hiring ${unique()}`,
        type: 'FULL_TIME',
        mode: 'ON_CAMPUS',
        createdById: 't',
      },
    });
    const user = await makeUser(college.id, { role: 'TNP_STAFF' });
    const browser = new Browser(app);
    await browser.signIn(user, college.slug);
    return { company, contacts, drive, user, browser };
  }

  const emailJobsFor = (driveId: string, requests: number) =>
    emailJobs.filter((j) => j.jobId.startsWith('company-')).slice(-requests);

  it('queues one email per contact with the fields filled in and replies to the sender', async () => {
    const { company, contacts, drive, user, browser } = await setup(collegeA);
    const [priya, ravi] = contacts;
    const res = await browser.send('post', `/api/v1/drives/${drive.id}/email`, {
      contactIds: [priya?.id, ravi?.id],
      subject: 'Campus recruitment: {driveTitle}',
      body: 'Dear {companyName} team,\n\nPlease share your dates for {driveTitle}.',
    });
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ queued: 2 });

    const jobs = emailJobsFor(drive.id, 2);
    expect(jobs).toHaveLength(2);
    expect(jobs.map((j) => (j.payload as { to: string }).to).sort()).toEqual(
      [priya?.email, ravi?.email].sort(),
    );
    expect(jobs[0]?.name).toBe('send');
    expect(jobs[0]?.payload).toMatchObject({
      template: 'company-email',
      institutionId: collegeA.id,
      sentById: user.id,
      replyTo: user.email,
      data: {
        subject: `Campus recruitment: ${drive.title}`,
        body: `Dear ${company.name} team,\n\nPlease share your dates for ${drive.title}.`,
        senderName: user.name,
      },
    });
    expect(
      await unscopedPrisma.auditLog.count({
        where: { action: 'drive.email', entityId: drive.id, actorId: user.id },
      }),
    ).toBe(1);
  });

  it('refuses a typo in a field, a subject with a line break and another company’s contact', async () => {
    const { contacts, drive, browser } = await setup(collegeA);
    const other = await setup(collegeA);
    const id = contacts[0]?.id;
    const send = (over: object) =>
      browser.send('post', `/api/v1/drives/${drive.id}/email`, {
        contactIds: [id],
        subject: 'Hello',
        body: 'Dear {companyName}',
        ...over,
      });
    expect((await send({ body: 'Dear {companyNmae}' })).status).toBe(400);
    expect((await send({ subject: 'Line\nBcc: x@evil.test' })).status).toBe(400);
    expect((await send({ contactIds: [] })).status).toBe(400);
    const foreign = await send({ contactIds: [other.contacts[0]?.id] });
    expect(foreign.status).toBe(400);
    expect(errorCode(foreign)).toBe('VALIDATION_FAILED');
  });

  it('needs email:send, and cannot reach another college’s drive', async () => {
    const a = await setup(collegeA);
    const b = await setup(collegeB);
    const payload = { contactIds: [b.contacts[0]?.id], subject: 'Hi', body: 'Hello' };
    expect(
      (await b.browser.send('post', `/api/v1/drives/${a.drive.id}/email`, payload)).status,
    ).toBe(404);
    const student = await makeUser(collegeA.id, { role: 'STUDENT' });
    const browser = new Browser(app);
    await browser.signIn(student, collegeA.slug);
    const res = await browser.send('post', `/api/v1/drives/${a.drive.id}/email`, {
      ...payload,
      contactIds: [a.contacts[0]?.id],
    });
    expect(errorCode(res)).toBe('FORBIDDEN');
    expect(
      (await new Browser(app).send('post', `/api/v1/drives/${a.drive.id}/email`, payload)).status,
    ).toBe(401);
  });
});
