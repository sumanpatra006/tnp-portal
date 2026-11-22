import type { MyApplicationDto } from '@tnp/shared';
import type { ApplicationWithEvents } from './applications.repository.js';

type Summary = Pick<MyApplicationDto, 'drive' | 'jobProfile'>;
type Round = { id: string; sequence: number; name: string; isFinal: boolean };

/** An application as its student sees it. */
export const toMyApplication = (
  a: ApplicationWithEvents,
  summary: Summary,
  rounds: Round[],
  now: Date,
): MyApplicationDto => {
  const outcomes = new Map(a.results.map((r) => [r.roundId, r.outcome]));
  const closes = summary.drive.registrationClosesAt;
  return {
    id: a.id,
    status: a.status,
    appliedAt: a.appliedAt.toISOString(),
    withdrawnAt: a.withdrawnAt?.toISOString() ?? null,
    drive: summary.drive,
    jobProfile: summary.jobProfile,
    events: a.events.map((e) => ({
      event: e.event,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      note: e.note,
      createdAt: e.createdAt.toISOString(),
    })),
    rounds: rounds.map((r) => ({ ...r, outcome: outcomes.get(r.id) ?? null })),
    canWithdraw:
      a.status === 'APPLIED' &&
      summary.drive.status === 'REGISTRATION_OPEN' &&
      closes !== null &&
      Date.parse(closes) > now.getTime(),
  };
};
