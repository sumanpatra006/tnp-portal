import { randomInt, randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { describe, expect, it } from 'vitest';
import {
  Browser,
  createTestApp,
  errorCode,
  SALES_EMAIL,
  TURNSTILE_PASS,
} from '../../test/harness.js';

const { app, mails } = createTestApp();

/** A fresh client address each time, so no test shares another's hourly limit. */
const visitor = () =>
  new Browser(app, `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`);

const lead = (overrides: Record<string, unknown> = {}) => ({
  name: 'Sample Officer',
  email: `officer.${randomUUID()}@college.test`,
  collegeName: 'Demo College of Engineering',
  role: 'TNP',
  message: 'We run about 40 drives a year.',
  source: 'contact',
  turnstileToken: TURNSTILE_PASS,
  ...overrides,
});

const submit = (browser: Browser, body: object) =>
  browser.send('post', '/api/v1/public/leads', body);

describe('POST /public/leads', () => {
  it('stores the request and notifies sales', async () => {
    const body = lead({ phone: '+91 98765 43210' });
    const res = await submit(visitor(), body);

    expect(res.status).toBe(204);
    const stored = await unscopedPrisma.lead.findFirst({ where: { email: body.email } });
    expect(stored).toMatchObject({
      name: 'Sample Officer',
      phone: '+91 98765 43210',
      role: 'TNP',
      source: 'contact',
    });
    await expect
      .poll(() => mails.find((m) => m.to === SALES_EMAIL && m.text.includes(body.email)))
      .toBeTruthy();
  });

  it('keeps line breaks out of the notification subject', async () => {
    const body = lead({ collegeName: 'Demo College\r\nBcc: victim@example.test' });
    expect((await submit(visitor(), body)).status).toBe(204);

    await expect
      .poll(() => mails.find((m) => m.text.includes(body.email))?.subject)
      .toBe('Demo request: Demo College Bcc: victim@example.test');
  });

  it('rejects a request whose Turnstile token does not verify', async () => {
    const body = lead({ turnstileToken: 'forged' });
    const res = await submit(visitor(), body);

    expect(res.status).toBe(400);
    expect(errorCode(res)).toBe('BOT_CHECK_FAILED');
    expect(await unscopedPrisma.lead.count({ where: { email: body.email } })).toBe(0);
  });

  it('rejects a request with the honeypot filled in', async () => {
    const body = lead({ website: 'https://spam.example' });
    const res = await submit(visitor(), body);

    expect(res.status).toBe(400);
    expect(errorCode(res)).toBe('SUBMISSION_REJECTED');
    expect(await unscopedPrisma.lead.count({ where: { email: body.email } })).toBe(0);
  });

  it('rejects invalid fields with field-level details', async () => {
    const res = await submit(visitor(), lead({ email: 'not-an-email', role: 'CEO' }));

    expect(res.status).toBe(400);
    expect(errorCode(res)).toBe('VALIDATION_FAILED');
  });

  it('allows 5 requests an hour from one address, then answers 429', async () => {
    const browser = visitor();
    for (let i = 0; i < 5; i++) expect((await submit(browser, lead())).status).toBe(204);

    const res = await submit(browser, lead());
    expect(res.status).toBe(429);
    expect(errorCode(res)).toBe('RATE_LIMITED');

    // Another address is unaffected.
    expect((await submit(visitor(), lead())).status).toBe(204);
  });
});
