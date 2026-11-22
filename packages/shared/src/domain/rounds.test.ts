import { describe, expect, it } from 'vitest';
import type { ApplicationStatus, RoundOutcome } from '../statuses.js';
import { nextRound, outcomeEvents } from './rounds.js';

const rounds = [
  { id: 'r2', sequence: 2 },
  { id: 'r1', sequence: 1 },
  { id: 'r3', sequence: 3 },
];

describe('nextRound', () => {
  it.each<[string, { roundId: string; outcome: RoundOutcome }[], string | null]>([
    ['the first round with no results', [], 'r1'],
    ['the round after the last one qualified', [{ roundId: 'r1', outcome: 'QUALIFIED' }], 'r2'],
    [
      'none after every round is qualified',
      [
        { roundId: 'r1', outcome: 'QUALIFIED' },
        { roundId: 'r2', outcome: 'QUALIFIED' },
        { roundId: 'r3', outcome: 'QUALIFIED' },
      ],
      null,
    ],
    ['none after a rejection', [{ roundId: 'r1', outcome: 'REJECTED' }], null],
    ['none after an absence', [{ roundId: 'r1', outcome: 'ABSENT' }], null],
  ])('is %s', (_label, results, expected) => {
    expect(nextRound(rounds, results)?.id ?? null).toBe(expected);
  });

  it('is null for a drive without rounds', () => {
    expect(nextRound([], [])).toBeNull();
  });
});

describe('outcomeEvents', () => {
  const first = { first: true, final: false };
  const middle = { first: false, final: false };
  const final = { first: false, final: true };
  const only = { first: true, final: true };

  it.each<[ApplicationStatus, RoundOutcome, { first: boolean; final: boolean }, string[] | null]>([
    ['APPLIED', 'QUALIFIED', first, ['SHORTLIST']],
    ['SHORTLISTED', 'QUALIFIED', middle, ['START_ROUNDS']],
    ['IN_ROUNDS', 'QUALIFIED', middle, []],
    ['IN_ROUNDS', 'QUALIFIED', final, ['SELECT']],
    ['SHORTLISTED', 'QUALIFIED', final, ['START_ROUNDS', 'SELECT']],
    ['APPLIED', 'QUALIFIED', only, ['SHORTLIST', 'START_ROUNDS', 'SELECT']],
    ['APPLIED', 'REJECTED', first, ['REJECT']],
    ['SHORTLISTED', 'ABSENT', middle, ['REJECT']],
    ['IN_ROUNDS', 'REJECTED', final, ['REJECT']],
    ['WITHDRAWN', 'QUALIFIED', first, null],
    ['WITHDRAWN', 'REJECTED', first, null],
    ['REJECTED', 'QUALIFIED', middle, null],
    ['SELECTED', 'QUALIFIED', final, null],
    ['SELECTED', 'REJECTED', final, null],
  ])('%s + %s → %j', (status, outcome, round, expected) => {
    expect(outcomeEvents(status, outcome, round)).toEqual(expected);
  });
});
