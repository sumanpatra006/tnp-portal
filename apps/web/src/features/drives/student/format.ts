import type { StudentDriveListItem } from '@tnp/shared';
import { formatDistanceToNowStrict } from 'date-fns';
import { formatLpa, formatStipend } from '@/lib/money';
import { formatWhen } from '../labels';

/** What the drive pays, best role first: "₹ 12 LPA", "₹ 25,000 a month". */
export function payText(d: Pick<StudentDriveListItem, 'maxCtcPaise' | 'maxStipendPaise'>) {
  const parts: string[] = [];
  if (d.maxStipendPaise !== null) parts.push(formatStipend(d.maxStipendPaise));
  if (d.maxCtcPaise !== null)
    parts.push(
      d.maxStipendPaise !== null
        ? `${formatLpa(d.maxCtcPaise)} on conversion`
        : formatLpa(d.maxCtcPaise),
    );
  return parts.join(' · ') || 'Pay not stated';
}

/** "Closes in 3 days" while open; "Opens 2 Dec 2026, 10:00 am" before. */
export function timingText(
  d: Pick<StudentDriveListItem, 'status' | 'registrationOpensAt' | 'registrationClosesAt'>,
) {
  if (d.status === 'REGISTRATION_OPEN' && d.registrationClosesAt) {
    return `Closes in ${formatDistanceToNowStrict(new Date(d.registrationClosesAt))}`;
  }
  return d.registrationOpensAt ? `Opens ${formatWhen(d.registrationOpensAt)}` : 'Opening soon';
}
