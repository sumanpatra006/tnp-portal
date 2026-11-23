import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { createNotificationPublisher, notifyChannel } from './notify-stream.js';
import type { Delivery } from './outbox.js';

const logger = pino({ level: 'silent' });
const delivery = (over: Partial<Delivery>): Delivery => ({
  eventId: 'e1',
  institutionId: 'i1',
  userId: 'u1',
  type: 'OFFER_ISSUED',
  title: 'Offer from Acme',
  body: 'Respond by Dec 12.',
  link: '/student/offers/abc',
  notificationId: 'n1',
  createdAt: new Date('2026-12-01T10:00:00Z'),
  email: true,
  ...over,
});

describe('notification publisher', () => {
  it('publishes each stored notification to its user’s channel', async () => {
    const sent: { channel: string; message: string }[] = [];
    const publish = createNotificationPublisher({
      redis: {
        publish: (channel, message) => {
          sent.push({ channel, message });
          return Promise.resolve(1);
        },
      },
      logger,
    });
    await publish([delivery({}), delivery({ userId: 'u2', notificationId: 'n2' })]);

    expect(sent.map((s) => s.channel)).toEqual([notifyChannel('u1'), notifyChannel('u2')]);
    expect(JSON.parse(sent[0]?.message ?? '')).toEqual({
      id: 'n1',
      type: 'OFFER_ISSUED',
      title: 'Offer from Acme',
      body: 'Respond by Dec 12.',
      link: '/student/offers/abc',
      readAt: null,
      createdAt: '2026-12-01T10:00:00.000Z',
    });
  });

  it('skips a delivery with no stored notification, and survives a failing publish', async () => {
    let calls = 0;
    const publish = createNotificationPublisher({
      redis: {
        publish: () => {
          calls += 1;
          return Promise.reject(new Error('redis down'));
        },
      },
      logger,
    });
    await expect(
      publish([delivery({ notificationId: null, createdAt: null }), delivery({})]),
    ).resolves.toBeUndefined();
    expect(calls).toBe(1);
  });
});
