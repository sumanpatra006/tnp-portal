import { randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { createTestTenant, dropTenants } from '@tnp/db/testing';
import type { EmailJob } from '@tnp/shared';
import type { Job } from 'bullmq';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Outgoing } from '../mailer.js';
import { createEmailProcessor, createNotificationEmailer } from './email.js';
import type { Delivery } from './outbox.js';

const logger = pino({ level: 'silent' });
const sent: Outgoing[] = [];
let failWith: Error | null = null;
const run = createEmailProcessor({
  logger,
  sender: {
    send: (mail) => {
      if (failWith) return Promise.reject(failWith);
      sent.push(mail);
      return Promise.resolve({ messageId: `<${randomUUID()}@test>`, response: '250 OK' });
    },
  },
});

let institutionId = '';
beforeAll(async () => {
  institutionId = await createTestTenant();
}, 30_000);
afterAll(async () => {
  await unscopedPrisma.emailLog.deleteMany({ where: { institutionId } });
  await dropTenants([institutionId]);
});

const notice = { name: 'Asha', title: 'Offer from Acme', body: null, url: 'https://x.test/o' };
const email = (to: string): EmailJob => ({
  template: 'offer-issued',
  to,
  institutionId,
  data: notice,
});
const job = (name: string, data: object, id = randomUUID(), attemptsMade = 0, attempts = 5) =>
  ({ id, name, data, attemptsMade, opts: { attempts } }) as unknown as Job;
const logOf = (key: string) => unscopedPrisma.emailLog.findUniqueOrThrow({ where: { key } });

describe('sending', () => {
  it('sends the rendered email and logs it as SENT', async () => {
    const to = `${randomUUID()}@college.test`;
    const id = randomUUID();
    await run(job('send', email(to), id));
    expect(sent.at(-1)).toMatchObject({ to, subject: 'Offer from Acme' });
    expect(sent.at(-1)?.html).toContain('<html');
    expect(sent.at(-1)?.text).toContain('Offer from Acme');
    expect(await logOf(id)).toMatchObject({
      institutionId,
      to: [to],
      template: 'offer-issued',
      status: 'SENT',
      error: null,
    });
  });

  it('sets the reply-to address when the job has one', async () => {
    await run(job('send', { ...email('c@college.test'), replyTo: 'tnp@college.test' }));
    expect(sent.at(-1)?.replyTo).toBe('tnp@college.test');
    await run(job('send', email('d@college.test')));
    expect(sent.at(-1)?.replyTo).toBeUndefined();
  });

  it('does not send again when the same job runs twice', async () => {
    const id = randomUUID();
    const to = `${randomUUID()}@college.test`;
    await run(job('send', email(to), id));
    const count = sent.length;
    await run(job('send', email(to), id));
    expect(sent).toHaveLength(count);
  });

  it('keeps the log QUEUED while retries remain, and FAILED after the last try', async () => {
    const id = randomUUID();
    failWith = new Error('SMTP down');
    await expect(run(job('send', email('a@college.test'), id, 0))).rejects.toThrow('SMTP down');
    expect(await logOf(id)).toMatchObject({ status: 'QUEUED', error: 'SMTP down' });

    await expect(run(job('send', email('a@college.test'), id, 4))).rejects.toThrow();
    expect((await logOf(id)).status).toBe('FAILED');

    // A later retry that works sends it and clears the error.
    failWith = null;
    const retry = randomUUID();
    failWith = new Error('x');
    await expect(run(job('send', email('b@college.test'), retry, 0))).rejects.toThrow();
    failWith = null;
    await run(job('send', email('b@college.test'), retry, 1));
    expect(await logOf(retry)).toMatchObject({ status: 'SENT', error: null });
  });

  it('refuses a template it does not know and data that does not fit', async () => {
    await expect(run(job('send', { template: 'nope', to: 'a@b.test', data: {} }))).rejects.toThrow(
      'Unknown email template',
    );
    await expect(
      run(job('send', { template: 'verify-email', to: 'a@b.test', data: { url: 'not a url' } })),
    ).rejects.toThrow();
  });
});

describe('delivery reports', () => {
  async function sentTo(to: string) {
    const id = randomUUID();
    await run(job('send', email(to), id));
    return logOf(id);
  }

  it('marks delivered and bounced by the provider id', async () => {
    const log = await sentTo(`${randomUUID()}@college.test`);
    await unscopedPrisma.emailLog.update({
      where: { id: log.id },
      data: { providerMessageId: 'prov-123' },
    });
    await run(
      job('delivery', { outcome: 'DELIVERED', providerEmailId: 'prov-123', to: [], subject: null }),
    );
    expect((await logOf(log.key)).status).toBe('DELIVERED');

    await run(
      job('delivery', { outcome: 'BOUNCED', providerEmailId: 'prov-123', to: [], subject: null }),
    );
    expect((await logOf(log.key)).status).toBe('BOUNCED');

    // A bounce is final.
    await run(
      job('delivery', { outcome: 'DELIVERED', providerEmailId: 'prov-123', to: [], subject: null }),
    );
    expect((await logOf(log.key)).status).toBe('BOUNCED');
  });

  it('finds the email by recipient and subject when the provider id is not ours', async () => {
    const to = `${randomUUID()}@college.test`;
    const log = await sentTo(to);
    await run(
      job('delivery', {
        outcome: 'BOUNCED',
        providerEmailId: 'resend-own-id',
        to: [to],
        subject: 'Offer from Acme',
      }),
    );
    const after = await logOf(log.key);
    expect(after.status).toBe('BOUNCED');
    expect(after.providerMessageId).not.toBeNull();
  });

  it('ignores a report about an email it never sent', async () => {
    await expect(
      run(
        job('delivery', {
          outcome: 'DELIVERED',
          providerEmailId: 'unknown',
          to: ['nobody@x.test'],
          subject: 'Nothing',
        }),
      ),
    ).resolves.toBeUndefined();
  });
});

describe('notification emails', () => {
  const delivery = (over: Partial<Delivery>): Delivery => ({
    eventId: randomUUID(),
    institutionId,
    userId: '',
    type: 'OFFER_ISSUED',
    title: 'Offer from Acme',
    body: 'Respond by Dec 12.',
    link: '/student/offers/abc',
    notificationId: null,
    createdAt: null,
    email: true,
    ...over,
  });

  it('queues one email per delivery the user wants, with a stable job id and an absolute link', async () => {
    const user = await unscopedPrisma.user.create({
      data: {
        institutionId,
        email: `${randomUUID()}@college.test`,
        name: 'Asha',
        role: 'STUDENT',
        status: 'ACTIVE',
      },
    });
    const queued: { job: EmailJob; key: string }[] = [];
    const emailer = createNotificationEmailer({
      queue: {
        add: (j, key) => {
          queued.push({ job: j, key });
          return Promise.resolve();
        },
      },
      webOrigin: 'https://portal.example.test',
      logger,
    });
    const wanted = delivery({ userId: user.id });
    await emailer([wanted, delivery({ userId: user.id, email: false })]);

    expect(queued).toHaveLength(1);
    expect(queued[0]?.key).toBe(`notify-${wanted.eventId}`);
    expect(queued[0]?.job).toMatchObject({
      template: 'offer-issued',
      to: user.email,
      institutionId,
      data: {
        name: 'Asha',
        title: 'Offer from Acme',
        url: 'https://portal.example.test/student/offers/abc',
      },
    });
  });
});
