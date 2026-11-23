import { NOTIFICATION_LABELS, NOTIFICATION_TYPES } from '@tnp/shared';
import { describe, expect, it } from 'vitest';
import { NOTIFICATION_TYPE_LABEL } from './labels';

describe('notification labels', () => {
  it('cover @tnp/shared, in the same order and words', () => {
    expect(Object.keys(NOTIFICATION_TYPE_LABEL)).toEqual([...NOTIFICATION_TYPES]);
    for (const type of NOTIFICATION_TYPES) {
      expect(NOTIFICATION_TYPE_LABEL[type]).toBe(NOTIFICATION_LABELS[type].label);
    }
  });
});
