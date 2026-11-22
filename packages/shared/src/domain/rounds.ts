import type { ApplicationStatus, RoundOutcome } from '../statuses.js';
import { applicationTransition, type ApplicationEventName } from './application.js';

type RoundRef = { id: string; sequence: number };
type ResultRef = { roundId: string; outcome: RoundOutcome };

/**
 * Pure: the round an application is waiting on, or null when it has none left (every round
 * recorded, or it went out in one). Rounds run in sequence; only QUALIFIED moves on.
 */
export function nextRound<R extends RoundRef>(
  rounds: readonly R[],
  results: readonly ResultRef[],
): R | null {
  const byRound = new Map(results.map((r) => [r.roundId, r.outcome]));
  for (const round of [...rounds].sort((a, b) => a.sequence - b.sequence)) {
    const outcome = byRound.get(round.id);
    if (outcome === undefined) return round;
    if (outcome !== 'QUALIFIED') return null;
  }
  return null;
}

/** The forward path of an application through the rounds, with the event for each step. */
const PATH: [ApplicationStatus, ApplicationEventName][] = [
  ['SHORTLISTED', 'SHORTLIST'],
  ['IN_ROUNDS', 'START_ROUNDS'],
  ['SELECTED', 'SELECT'],
];
const ORDER: ApplicationStatus[] = ['APPLIED', 'SHORTLISTED', 'IN_ROUNDS', 'SELECTED'];

/**
 * Pure: the transitions a round outcome makes, in order, or null when the application cannot
 * take one (withdrawn, rejected or selected). Qualifying the first round shortlists the
 * student, a later round puts them in rounds, and the final round selects them; rejected or
 * absent in any round rejects them.
 */
export function outcomeEvents(
  status: ApplicationStatus,
  outcome: RoundOutcome,
  round: { first: boolean; final: boolean },
): ApplicationEventName[] | null {
  if (outcome !== 'QUALIFIED') return applicationTransition(status, 'REJECT') ? ['REJECT'] : null;
  const from = ORDER.indexOf(status);
  if (from === -1 || status === 'SELECTED') return null;
  const target: ApplicationStatus = round.final
    ? 'SELECTED'
    : round.first
      ? 'SHORTLISTED'
      : 'IN_ROUNDS';
  const to = ORDER.indexOf(target);
  return PATH.slice(from, Math.max(from, to)).map(([, event]) => event);
}
