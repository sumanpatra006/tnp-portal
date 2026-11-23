import type { AddressInfo } from 'node:net';
import { Redis } from 'ioredis';
import { afterAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, useColleges } from '../../test/harness.js';

const { app } = createTestApp();
const { collegeA, makeUser } = useColleges();
const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';

const publisher = new Redis(REDIS_URL);
afterAll(() => publisher.quit());

async function student() {
  const user = await makeUser(collegeA.id, { role: 'STUDENT' });
  const browser = new Browser(app);
  await browser.signIn(user, collegeA.slug);
  return { user, browser };
}

/** Opens the stream on a real port, as a browser's EventSource would, with the user's cookies. */
async function open(browser: Browser) {
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const controller = new AbortController();
  const cookie = [...browser.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  const res = await fetch(`http://127.0.0.1:${port}/api/v1/me/notifications/stream`, {
    headers: { Cookie: cookie },
    signal: controller.signal,
  });
  const reader = res.body?.getReader();
  const decoder = new TextDecoder();
  let seen = '';
  /** Reads until the text contains `needle` or the time is up; returns everything read so far. */
  const until = async (needle: string, ms = 3000) => {
    const deadline = Date.now() + ms;
    while (reader && !seen.includes(needle) && Date.now() < deadline) {
      const next = await Promise.race([
        reader.read(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 200)),
      ]);
      if (next && !next.done) seen += decoder.decode(next.value as Uint8Array);
    }
    return seen;
  };
  const close = () => {
    controller.abort();
    server.close();
  };
  return { res, until, close };
}

const note = {
  id: 'n1',
  type: 'OFFER_ISSUED',
  title: 'Offer from Acme',
  body: null,
  link: null,
  readAt: null,
  createdAt: '2026-12-01T10:00:00.000Z',
};

describe('GET /me/notifications/stream', () => {
  it('sends a notification as soon as the worker publishes it, and pings while idle', async () => {
    const me = await student();
    const stream = await open(me.browser);
    expect(stream.res.status).toBe(200);
    expect(stream.res.headers.get('content-type')).toContain('text/event-stream');
    expect(await stream.until('retry: 5000')).toContain('retry: 5000');
    expect(await stream.until(': ping')).toContain(': ping');

    // The subscription is made as the stream opens; publish until it has been heard.
    let heard = '';
    for (let i = 0; i < 20 && !heard.includes('event: notification'); i += 1) {
      await publisher.publish(`notify:${me.user.id}`, JSON.stringify(note));
      heard = await stream.until('event: notification', 200);
    }
    expect(heard).toContain(`event: notification\ndata: ${JSON.stringify(note)}`);
    stream.close();
  });

  it('does not deliver another user’s notifications', async () => {
    const me = await student();
    const other = await student();
    const stream = await open(me.browser);
    await stream.until('retry: 5000');
    await publisher.publish(`notify:${other.user.id}`, JSON.stringify(note));
    expect(await stream.until('event: notification', 600)).not.toContain('event: notification');
    stream.close();
  });

  it('needs a signed-in student', async () => {
    const anonymous = await new Browser(app).send('get', '/api/v1/me/notifications/stream');
    expect(anonymous.status).toBe(401);
    const staff = await makeUser(collegeA.id, { role: 'TNP_STAFF' });
    const browser = new Browser(app);
    await browser.signIn(staff, collegeA.slug);
    expect((await browser.send('get', '/api/v1/me/notifications/stream')).status).toBe(403);
  });
});
