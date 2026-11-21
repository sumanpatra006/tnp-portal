import { describe, expect, it } from 'vitest';
import { VERIFICATION_STATUSES, type VerificationStatus } from '../schemas/profile.js';
import { transition, VERIFICATION_EVENTS, type VerificationEventName } from './verification.js';

const ALLOWED: [VerificationStatus, VerificationEventName, VerificationStatus][] = [
  ['DRAFT', 'SUBMIT', 'SUBMITTED'],
  ['SUBMITTED', 'VERIFY', 'VERIFIED'],
  ['SUBMITTED', 'REQUEST_CHANGES', 'CHANGES_REQUESTED'],
  ['CHANGES_REQUESTED', 'SUBMIT', 'SUBMITTED'],
  ['VERIFIED', 'APPROVE_CHANGE', 'SUBMITTED'],
];

describe('verification transition', () => {
  it.each(ALLOWED)('%s --%s--> %s', (from, event, to) => {
    expect(transition(from, event)).toBe(to);
  });

  // Every other pair, so a new edge cannot slip in unnoticed.
  const forbidden = VERIFICATION_STATUSES.flatMap((from) =>
    VERIFICATION_EVENTS.filter((e) => !ALLOWED.some(([f, ev]) => f === from && ev === e)).map(
      (event) => [from, event] as const,
    ),
  );

  it('has exactly 15 forbidden pairs', () => {
    expect(forbidden).toHaveLength(VERIFICATION_STATUSES.length * VERIFICATION_EVENTS.length - 5);
  });

  it.each(forbidden)('%s cannot take %s', (from, event) => {
    expect(transition(from, event)).toBeNull();
  });
});
