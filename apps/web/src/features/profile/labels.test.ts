import {
  ACTIVITY_KINDS,
  DOC_TYPES,
  EXP_TYPES,
  GENDERS,
  MAX_SEMESTER,
  PROFILE_REQUIREMENTS,
  UPLOAD_MAX_BYTES,
  VERIFICATION_STATUSES,
} from '@tnp/shared';
import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_LABEL,
  DOC_TYPE_OPTIONS,
  EXP_LABEL,
  GENDER_OPTIONS,
  REQUIREMENTS,
  SEMESTERS,
  STATUS_LABEL,
  UPLOAD_LIMIT_BYTES,
} from './labels';

describe('profile builder constants', () => {
  it('match @tnp/shared, in the same order', () => {
    expect(GENDER_OPTIONS).toEqual([...GENDERS]);
    expect(DOC_TYPE_OPTIONS).toEqual([...DOC_TYPES]);
    expect(REQUIREMENTS).toEqual([...PROFILE_REQUIREMENTS]);
    expect(UPLOAD_LIMIT_BYTES).toBe(UPLOAD_MAX_BYTES);
    expect(SEMESTERS).toBe(MAX_SEMESTER);
    expect(Object.keys(STATUS_LABEL)).toEqual([...VERIFICATION_STATUSES]);
    expect(Object.keys(EXP_LABEL)).toEqual([...EXP_TYPES]);
    expect(Object.keys(ACTIVITY_LABEL)).toEqual([...ACTIVITY_KINDS]);
  });
});
