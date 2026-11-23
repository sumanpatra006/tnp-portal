import { randomUUID } from 'node:crypto';
import { unscopedPrisma } from '@tnp/db';
import { createTestTenant, dropTenants } from '@tnp/db/testing';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOutboxPoller, MAX_ATTEMPTS, type Delivery } from './outbox.js';

const logger = pino({ level: 'silent' });
const deliveries: Delivery[] = [];
/** The two colleges of this file, so other suites' events in the same database are left alone. */
const tenants: string[] = [];
const poller = createOutboxPoller({
  logger,
  onlyInstitutions: tenants,
  afterCommit: (d) => {
    deliveries.push(...d);
    return Promise.resolve();
  },
});

let institutionId = '';
let otherInstitutionId = '';
let departmentId = '';
let driveId = '';
let jobProfileId = '';

beforeAll(async () => {
  institutionId = await createTestTenant();
  otherInstitutionId = await createTestTenant();
  tenants.push(institutionId, otherInstitutionId);
  ({ id: departmentId } = await unscopedPrisma.department.create({
    data: { institutionId, code: 'CSE', name: 'CSE' },
  }));
  const company = await unscopedPrisma.company.create({
    data: { institutionId, name: 'Acme Systems', createdById: 't' },
  });
  const drive = await unscopedPrisma.drive.create({
    data: {
      institutionId,
      companyId: company.id,
      title: 'Campus hiring 2027',
      type: 'FULL_TIME',
      mode: 'ON_CAMPUS',
      createdById: 't',
      jobProfiles: { create: [{ institutionId, title: 'Engineer' }] },
    },
    include: { jobProfiles: true },
  });
  driveId = drive.id;
  jobProfileId = drive.jobProfiles[0]?.id ?? '';
}, 30_000);

afterAll(() => dropTenants([institutionId, otherInstitutionId]));

const student = (id = institutionId) =>
  unscopedPrisma.user.create({
    data: { institutionId: id, email: `${randomUUID()}@x.test`, name: 'S', role: 'STUDENT' },
  });

const emit = (type: string, payload: object, id = institutionId, dedupeKey?: string) =>
  unscopedPrisma.outboxEvent.create({
    data: { institutionId: id, type, payload, dedupeKey },
  });

const eventOf = (id: string) => unscopedPrisma.outboxEvent.findUniqueOrThrow({ where: { id } });
const notificationsOf = (userId: string) =>
  unscopedPrisma.notification.findMany({ where: { userId } });

/** Polls until every given event is processed (or MAX polls), as the worker would. */
async function drain(ids: string[]) {
  for (let i = 0; i < 20; i += 1) {
    await poller.pollOnce();
    const left = await unscopedPrisma.outboxEvent.count({
      where: { id: { in: ids }, processedAt: null, attempts: { lt: MAX_ATTEMPTS } },
    });
    if (left === 0) return;
  }
}

async function offerFor(userId: string, acceptBy = new Date('2027-01-10T10:00:00Z')) {
  const profile = await unscopedPrisma.studentProfile.create({
    data: {
      institutionId,
      userId,
      regNo: randomUUID().slice(0, 8),
      departmentId,
      graduationYear: 2027,
    },
  });
  const application = await unscopedPrisma.application.create({
    data: {
      institutionId,
      studentId: profile.id,
      driveId,
      jobProfileId,
      status: 'SELECTED',
    },
  });
  return unscopedPrisma.offer.create({
    data: { institutionId, applicationId: application.id, acceptBy, issuedById: 't' },
  });
}

describe('outbox poller', () => {
  it('turns an offer event into a notification that links to the offer', async () => {
    const user = await student();
    const offer = await offerFor(user.id);
    const event = await emit('OFFER_ISSUED', { offerId: offer.id });
    await drain([event.id]);

    const [n] = await notificationsOf(user.id);
    expect(n).toMatchObject({
      institutionId,
      type: 'OFFER_ISSUED',
      title: 'Offer from Acme Systems',
      link: `/student/offers/${offer.id}`,
      readAt: null,
    });
    expect(n?.body).toContain('Campus hiring 2027');
    expect((await eventOf(event.id)).processedAt).not.toBeNull();
    expect(deliveries.find((d) => d.notificationId === n?.id)?.email).toBe(true);
  });

  it('writes a round result in words', async () => {
    const user = await student();
    const { applicationId } = await offerFor(user.id);
    const round = await unscopedPrisma.round.create({
      data: {
        institutionId,
        driveId,
        sequence: 1,
        name: 'Aptitude test',
        type: 'APTITUDE',
        isFinal: false,
      },
    });
    const event = await emit('ROUND_RESULT', {
      applicationId,
      roundId: round.id,
      outcome: 'QUALIFIED',
    });
    await drain([event.id]);
    expect((await notificationsOf(user.id))[0]).toMatchObject({
      type: 'ROUND_RESULT',
      title: 'Aptitude test: you qualified',
    });
  });

  it('skips the in-app notification when the user turned the type off, but still reports the email choice', async () => {
    const user = await student();
    await unscopedPrisma.notificationPreference.create({
      data: { institutionId, userId: user.id, type: 'PROFILE_VERIFIED', inApp: false, email: true },
    });
    const event = await emit('PROFILE_VERIFIED', { userId: user.id });
    await drain([event.id]);
    expect(await notificationsOf(user.id)).toHaveLength(0);
    expect((await eventOf(event.id)).processedAt).not.toBeNull();
    expect(deliveries.find((d) => d.userId === user.id)).toMatchObject({
      notificationId: null,
      email: true,
    });
  });

  it('handles each event once with several pollers running at the same time', async () => {
    const users = await Promise.all(Array.from({ length: 40 }, () => student()));
    const events = await Promise.all(users.map((u) => emit('PROFILE_VERIFIED', { userId: u.id })));
    const ids = events.map((e) => e.id);
    const racers = [
      poller,
      createOutboxPoller({ logger, onlyInstitutions: tenants }),
      createOutboxPoller({ logger, onlyInstitutions: tenants }),
    ];
    for (let i = 0; i < 10; i += 1) {
      await Promise.all(racers.map((p) => p.pollOnce()));
    }
    const stored = await unscopedPrisma.notification.groupBy({
      by: ['userId'],
      where: { userId: { in: users.map((u) => u.id) } },
      _count: true,
    });
    expect(stored).toHaveLength(40);
    expect(stored.every((s) => s._count === 1)).toBe(true);
    expect(
      await unscopedPrisma.outboxEvent.count({ where: { id: { in: ids }, processedAt: null } }),
    ).toBe(0);
  });

  it('gives up on an event it cannot read after MAX_ATTEMPTS, keeping the reason', async () => {
    const event = await emit('NO_SUCH_EVENT', {});
    for (let i = 0; i < MAX_ATTEMPTS + 2; i += 1) await poller.pollOnce();
    const row = await eventOf(event.id);
    expect(row.processedAt).toBeNull();
    expect(row.attempts).toBe(MAX_ATTEMPTS);
    expect(row.lastError).toContain('Unknown outbox event type');
  });

  it('finishes the event, without a notification, when the user is gone', async () => {
    const user = await student();
    const event = await emit('PROFILE_VERIFIED', { userId: user.id });
    await unscopedPrisma.user.delete({ where: { id: user.id } });
    await drain([event.id]);
    expect((await eventOf(event.id)).processedAt).not.toBeNull();
  });

  it('never notifies a user of another college', async () => {
    const outsider = await student(otherInstitutionId);
    const event = await emit('PROFILE_VERIFIED', { userId: outsider.id });
    await drain([event.id]);
    expect(await notificationsOf(outsider.id)).toHaveLength(0);
    expect((await eventOf(event.id)).processedAt).not.toBeNull();
  });

  it('does not remind about an offer that was already answered', async () => {
    const user = await student();
    const offer = await offerFor(user.id);
    await unscopedPrisma.offer.update({ where: { id: offer.id }, data: { status: 'ACCEPTED' } });
    const event = await emit('OFFER_EXPIRING', { offerId: offer.id });
    await drain([event.id]);
    expect(await notificationsOf(user.id)).toHaveLength(0);
  });

  it('turns an announcement into a notification, and says email only when T&P chose it', async () => {
    const user = await student();
    const announcement = await unscopedPrisma.announcement.create({
      data: {
        institutionId,
        title: 'Orientation on Monday',
        body: 'Be in the main hall at 10.',
        createdById: 't',
      },
    });
    const plain = await emit('ANNOUNCEMENT', {
      announcementId: announcement.id,
      userId: user.id,
      email: false,
    });
    const mailed = await emit('ANNOUNCEMENT', {
      announcementId: announcement.id,
      userId: user.id,
      email: true,
    });
    await drain([plain.id, mailed.id]);

    const stored = await notificationsOf(user.id);
    expect(stored).toHaveLength(2);
    expect(stored[0]).toMatchObject({
      type: 'ANNOUNCEMENT',
      title: 'Orientation on Monday',
      link: '/student/announcements',
    });
    const forUser = deliveries.filter((d) => d.userId === user.id && d.type === 'ANNOUNCEMENT');
    expect(forUser.map((d) => d.email).sort()).toEqual([false, true]);
  });

  it('says nothing about an announcement deleted or expired since it was posted', async () => {
    const user = await student();
    const gone = await unscopedPrisma.announcement.create({
      data: {
        institutionId,
        title: 'Old',
        body: 'Old news',
        createdById: 't',
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const event = await emit('ANNOUNCEMENT', {
      announcementId: gone.id,
      userId: user.id,
      email: true,
    });
    await drain([event.id]);
    expect(await notificationsOf(user.id)).toHaveLength(0);
    expect((await eventOf(event.id)).processedAt).not.toBeNull();
  });

  it('keeps one event per dedupe key', async () => {
    const user = await student();
    const key = `test:${randomUUID()}`;
    await emit('PROFILE_VERIFIED', { userId: user.id }, institutionId, key);
    await expect(
      emit('PROFILE_VERIFIED', { userId: user.id }, institutionId, key),
    ).rejects.toThrow();
  });
});
