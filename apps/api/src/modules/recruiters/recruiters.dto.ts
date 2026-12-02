import type { OfferSubmissionDto } from '@tnp/shared';
import type { SubmissionRow } from './recruiters.repository.js';

/** Paise fit a JS integer well past any realistic CTC, so BigInt is widened for JSON. */
const money = (value: bigint | null) => (value === null ? null : Number(value));

/** The key itself never leaves the API: a reader asks for a short-lived link instead. */
export const toOfferSubmission = (row: SubmissionRow): OfferSubmissionDto => ({
  id: row.id,
  applicationId: row.applicationId,
  driveId: row.application.driveId,
  status: row.status,
  ctcPaise: money(row.ctcPaise),
  stipendPaise: money(row.stipendPaise),
  joiningDate: row.joiningDate?.toISOString().slice(0, 10) ?? null,
  hasLetter: row.offerLetterKey !== null,
  note: row.note,
  reviewNote: row.reviewNote,
  reviewedAt: row.reviewedAt?.toISOString() ?? null,
  offerId: row.offerId,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});
