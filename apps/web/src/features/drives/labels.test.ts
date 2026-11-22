import {
  CALENDAR_KINDS,
  DRIVE_MODES,
  DRIVE_STATUSES,
  DRIVE_TYPES,
  ELIGIBILITY_REASON_CODES,
  PUBLISH_PROBLEMS,
  ROUND_TYPES,
} from '@tnp/shared';
import { describe, expect, it } from 'vitest';
import {
  CALENDAR_KIND_LABEL,
  DRIVE_MODE_LABEL,
  DRIVE_STATUS_LABEL,
  DRIVE_TYPE_LABEL,
  PUBLISH_PROBLEM_LABEL,
  REASON_LABEL,
  ROUND_TYPE_LABEL,
} from './labels';

describe('drive labels', () => {
  it('cover @tnp/shared, in the same order', () => {
    expect(Object.keys(DRIVE_STATUS_LABEL)).toEqual([...DRIVE_STATUSES]);
    expect(Object.keys(DRIVE_TYPE_LABEL)).toEqual([...DRIVE_TYPES]);
    expect(Object.keys(DRIVE_MODE_LABEL)).toEqual([...DRIVE_MODES]);
    expect(Object.keys(ROUND_TYPE_LABEL)).toEqual([...ROUND_TYPES]);
    expect(Object.keys(REASON_LABEL)).toEqual([...ELIGIBILITY_REASON_CODES]);
    expect(Object.keys(PUBLISH_PROBLEM_LABEL)).toEqual([...PUBLISH_PROBLEMS]);
    expect(Object.keys(CALENDAR_KIND_LABEL)).toEqual([...CALENDAR_KINDS]);
  });
});
