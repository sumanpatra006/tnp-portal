import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CHANNELS,
  NOTIFICATION_LABELS,
  NOTIFICATION_TYPES,
  isNotificationType,
  outboxPayloads,
} from './notifications.js';

describe('notification types', () => {
  it.each(NOTIFICATION_TYPES)('%s has defaults, a label and a payload schema', (type) => {
    expect(DEFAULT_CHANNELS[type].inApp).toBe(true);
    expect(NOTIFICATION_LABELS[type].label).not.toBe('');
    expect(Object.keys(outboxPayloads)).toContain(type);
  });

  it('recognises only its own types', () => {
    expect(isNotificationType('OFFER_ISSUED')).toBe(true);
    expect(isNotificationType('SOMETHING_ELSE')).toBe(false);
  });

  it('payloads carry ids, and reject anything else', () => {
    const ok = outboxPayloads.OFFER_ISSUED.safeParse({ offerId: 'cmabcdefghijklmnopqrstuvw' });
    expect(ok.success).toBe(true);
    expect(outboxPayloads.OFFER_ISSUED.safeParse({ offerId: 'not an id' }).success).toBe(false);
    expect(outboxPayloads.OFFER_ISSUED.safeParse({}).success).toBe(false);
  });
});
