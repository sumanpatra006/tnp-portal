import { describe, expect, it } from 'vitest';
import { APPLICATION_STATUSES } from '../statuses.js';
import { APPLICATION_EVENTS, applicationTransition } from './application.js';

describe('applicationTransition', () => {
  const allowed = [
    ['APPLIED', 'WITHDRAW', 'WITHDRAWN'],
    ['APPLIED', 'AUTO_WITHDRAW', 'WITHDRAWN'],
    ['SHORTLISTED', 'AUTO_WITHDRAW', 'WITHDRAWN'],
    ['IN_ROUNDS', 'AUTO_WITHDRAW', 'WITHDRAWN'],
    ['APPLIED', 'SHORTLIST', 'SHORTLISTED'],
    ['APPLIED', 'REJECT', 'REJECTED'],
    ['SHORTLISTED', 'START_ROUNDS', 'IN_ROUNDS'],
    ['SHORTLISTED', 'REJECT', 'REJECTED'],
    ['IN_ROUNDS', 'SELECT', 'SELECTED'],
    ['IN_ROUNDS', 'REJECT', 'REJECTED'],
  ] as const;

  it.each(allowed)('%s + %s → %s', (from, event, to) => {
    expect(applicationTransition(from, event)).toBe(to);
  });

  it('refuses every other move', () => {
    const ok = new Set(allowed.map(([from, event]) => `${from}:${event}`));
    for (const from of APPLICATION_STATUSES) {
      for (const event of APPLICATION_EVENTS) {
        if (!ok.has(`${from}:${event}`)) {
          expect(applicationTransition(from, event), `${from}:${event}`).toBeNull();
        }
      }
    }
  });
});
