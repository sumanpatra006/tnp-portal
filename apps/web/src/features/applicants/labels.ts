import type { RoundOutcome } from '@tnp/shared';

export const OUTCOME_LABEL: Record<RoundOutcome, string> = {
  QUALIFIED: 'Qualified',
  REJECTED: 'Not selected',
  ABSENT: 'Absent',
};
