import {
  ACCEPT_PROBLEMS,
  APPLICATION_EVENTS,
  APPLICATION_STATUSES,
  OFFER_STATUSES,
  stageFromApplicationStatus,
} from '@tnp/shared';
import { describe, expect, it } from 'vitest';
import {
  ACCEPT_PROBLEM_TEXT,
  APPLICATION_STATUS_LABEL,
  EVENT_LABEL,
  OFFER_STATUS_LABEL,
  stageOf,
} from './labels';

describe('application labels', () => {
  it('cover @tnp/shared, in the same order', () => {
    expect(Object.keys(APPLICATION_STATUS_LABEL)).toEqual([...APPLICATION_STATUSES]);
    expect(Object.keys(OFFER_STATUS_LABEL)).toEqual([...OFFER_STATUSES]);
    expect(Object.keys(ACCEPT_PROBLEM_TEXT)).toEqual([...ACCEPT_PROBLEMS]);
    for (const event of APPLICATION_EVENTS) expect(EVENT_LABEL[event], event).toBeTruthy();
  });

  it('map statuses to the same stole stages', () => {
    for (const status of APPLICATION_STATUSES) {
      for (const offer of [undefined, ...OFFER_STATUSES]) {
        expect(stageOf(status, offer)).toBe(stageFromApplicationStatus(status, offer));
      }
    }
  });
});
