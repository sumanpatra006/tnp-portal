import { randomUUID } from 'node:crypto';
import { forTenant, unscopedPrisma } from '@tnp/db';
import { expectTenantIsolation } from '@tnp/db/testing';
import { DEFAULT_CHANNELS, NOTIFICATION_TYPES, type NotificationListDto } from '@tnp/shared';
import { describe, expect, it } from 'vitest';
import { Browser, createTestApp, errorCode, useColleges } from '../../test/harness.js';
import { addOutbox } from '../../utils/outbox.js';
import { createNotificationsRepository } from './notifications.repository.js';

const { app } = createTestApp();
const { collegeA, collegeB, makeUser } = useColleges();

async function student(college: { id: string; slug: string }) {
  const user = await makeUser(college.id, { role: 'STUDENT' });
  const browser = new Browser(app);
  await browser.signIn(user, college.slug);
  return { user, browser };
}

const notify = (institutionId: string, userId: string, title: string, readAt: Date | null = null) =>
  unscopedPrisma.notification.create({
    data: { institutionId, userId, type: 'OFFER_ISSUED', title, readAt },
  });

const list = (res: { body: unknown }) => res.body as NotificationListDto;

describe('GET /me/notifications', () => {
  it('lists only the signed-in user’s notifications, newest first, with the unread count', async () => {
    const me = await student(collegeA);
    const other = await student(collegeA);
    await notify(collegeA.id, me.user.id, 'first');
    await notify(collegeA.id, me.user.id, 'second');
    await notify(collegeA.id, me.user.id, 'old', new Date());
    await notify(collegeA.id, other.user.id, 'not mine');

    const res = await me.browser.send('get', '/api/v1/me/notifications');
    expect(res.status).toBe(200);
    expect(list(res).data.map((n) => n.title)).toEqual(['old', 'second', 'first']);
    expect(list(res).unreadCount).toBe(2);

    const unread = await me.browser.send('get', '/api/v1/me/notifications?unread=true');
    expect(list(unread).data.map((n) => n.title)).toEqual(['second', 'first']);

    await unscopedPrisma.notification.create({
      data: {
        institutionId: collegeA.id,
        userId: me.user.id,
        type: 'ROUND_RESULT',
        title: 'round',
      },
    });
    const byType = await me.browser.send('get', '/api/v1/me/notifications?type=ROUND_RESULT');
    expect(list(byType).data.map((n) => n.title)).toEqual(['round']);
    expect((await me.browser.send('get', '/api/v1/me/notifications?type=NOPE')).status).toBe(400);
  });

  it('pages with a cursor', async () => {
    const me = await student(collegeA);
    for (const title of ['a', 'b', 'c']) await notify(collegeA.id, me.user.id, title);
    const first = list(await me.browser.send('get', '/api/v1/me/notifications?limit=2'));
    expect(first.data).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    const second = list(
      await me.browser.send('get', `/api/v1/me/notifications?limit=2&cursor=${first.nextCursor}`),
    );
    expect(second.data).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
  });

  it('is for signed-in students only', async () => {
    expect((await new Browser(app).send('get', '/api/v1/me/notifications')).status).toBe(401);
    const staff = await makeUser(collegeA.id, { role: 'TNP_STAFF' });
    const browser = new Browser(app);
    await browser.signIn(staff, collegeA.slug);
    const res = await browser.send('get', '/api/v1/me/notifications');
    expect(res.status).toBe(403);
  });
});

describe('POST /me/notifications/read', () => {
  it('marks the given notifications read, and only the user’s own', async () => {
    const me = await student(collegeA);
    const other = await student(collegeA);
    const a = await notify(collegeA.id, me.user.id, 'a');
    await notify(collegeA.id, me.user.id, 'b');
    const theirs = await notify(collegeA.id, other.user.id, 'theirs');

    const res = await me.browser.send('post', '/api/v1/me/notifications/read', {
      ids: [a.id, theirs.id],
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ unreadCount: 1 });
    const untouched = await unscopedPrisma.notification.findUniqueOrThrow({
      where: { id: theirs.id },
    });
    expect(untouched.readAt).toBeNull();
  });

  it('marks everything read when no ids are given', async () => {
    const me = await student(collegeA);
    await notify(collegeA.id, me.user.id, 'a');
    await notify(collegeA.id, me.user.id, 'b');
    const res = await me.browser.send('post', '/api/v1/me/notifications/read', {});
    expect(res.body).toEqual({ unreadCount: 0 });
  });

  it('rejects malformed ids', async () => {
    const me = await student(collegeA);
    const res = await me.browser.send('post', '/api/v1/me/notifications/read', { ids: ['nope'] });
    expect(res.status).toBe(400);
    expect(errorCode(res)).toBe('VALIDATION_FAILED');
  });
});

describe('notification preferences', () => {
  it('starts from the defaults for every type', async () => {
    const me = await student(collegeA);
    const res = await me.browser.send('get', '/api/v1/me/notification-preferences');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: NOTIFICATION_TYPES.map((type) => ({ type, ...DEFAULT_CHANNELS[type] })),
    });
  });

  it('saves a choice and keeps the others at their defaults', async () => {
    const me = await student(collegeA);
    const put = await me.browser.send('put', '/api/v1/me/notification-preferences', {
      preferences: [{ type: 'DRIVE_PUBLISHED', email: false, inApp: false }],
    });
    expect(put.status).toBe(200);
    const data = (put.body as { data: { type: string; email: boolean; inApp: boolean }[] }).data;
    expect(data.find((p) => p.type === 'DRIVE_PUBLISHED')).toEqual({
      type: 'DRIVE_PUBLISHED',
      email: false,
      inApp: false,
    });
    expect(data.find((p) => p.type === 'OFFER_ISSUED')).toEqual({
      type: 'OFFER_ISSUED',
      ...DEFAULT_CHANNELS.OFFER_ISSUED,
    });

    // Saving again changes the same row rather than adding one.
    await me.browser.send('put', '/api/v1/me/notification-preferences', {
      preferences: [{ type: 'DRIVE_PUBLISHED', email: true, inApp: true }],
    });
    expect(
      await unscopedPrisma.notificationPreference.count({ where: { userId: me.user.id } }),
    ).toBe(1);
  });

  it('rejects an unknown type and a repeated type', async () => {
    const me = await student(collegeA);
    const unknown = await me.browser.send('put', '/api/v1/me/notification-preferences', {
      preferences: [{ type: 'NOPE', email: true, inApp: true }],
    });
    expect(unknown.status).toBe(400);
    const twice = await me.browser.send('put', '/api/v1/me/notification-preferences', {
      preferences: [
        { type: 'OFFER_ISSUED', email: true, inApp: true },
        { type: 'OFFER_ISSUED', email: false, inApp: true },
      ],
    });
    expect(twice.status).toBe(400);
  });
});

describe('the outbox', () => {
  const event = (userId: string) => ({ type: 'PROFILE_VERIFIED' as const, payload: { userId } });
  const eventsFor = (userId: string) =>
    unscopedPrisma.outboxEvent
      .findMany({
        where: { institutionId: collegeA.id, type: 'PROFILE_VERIFIED' },
      })
      .then((rows) => rows.filter((r) => (r.payload as { userId: string }).userId === userId));

  it('keeps an event when the transaction commits', async () => {
    const userId = randomUUID();
    await forTenant(collegeA.id).$transaction((tx) => addOutbox(tx, event(userId)));
    expect(await eventsFor(userId)).toHaveLength(1);
  });

  it('leaves no event when the transaction rolls back', async () => {
    const userId = randomUUID();
    await expect(
      forTenant(collegeA.id).$transaction(async (tx) => {
        await addOutbox(tx, event(userId));
        throw new Error('the change failed');
      }),
    ).rejects.toThrow('the change failed');
    expect(await eventsFor(userId)).toHaveLength(0);
  });

  it('ignores a second event with the same dedupe key', async () => {
    const userId = randomUUID();
    const dedupeKey = `test:${randomUUID()}`;
    const db = forTenant(collegeA.id);
    await db.$transaction((tx) => addOutbox(tx, { ...event(userId), dedupeKey }));
    await db.$transaction((tx) => addOutbox(tx, { ...event(userId), dedupeKey }));
    expect(await eventsFor(userId)).toHaveLength(1);
  });
});

describe('tenant isolation', () => {
  it('another college cannot read a notification', async () => {
    await expectTenantIsolation((db) => ({
      create: async () => {
        const institutionId = (await db.institution.findFirstOrThrow({ select: { id: true } })).id;
        const user = await unscopedPrisma.user.create({
          data: {
            institutionId,
            email: `${randomUUID()}@example.test`,
            name: 'Iso',
            role: 'STUDENT',
          },
        });
        return notify(institutionId, user.id, 'secret');
      },
      read: (id) => db.notification.findFirst({ where: { id } }),
      update: (id) => db.notification.updateMany({ where: { id }, data: { readAt: new Date() } }),
      remove: (id) => db.notification.deleteMany({ where: { id } }),
    }));
  });

  it('the repository never returns another user’s rows', async () => {
    const a = await student(collegeA);
    const b = await student(collegeB);
    await notify(collegeB.id, b.user.id, 'b only');
    const rows = await createNotificationsRepository(forTenant(collegeA.id)).list(b.user.id, {
      limit: 20,
    });
    expect(rows).toHaveLength(0);
    expect(a.user.id).not.toBe(b.user.id);
  });
});
