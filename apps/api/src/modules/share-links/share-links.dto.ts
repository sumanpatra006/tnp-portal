import {
  SHARE_MASKABLE_FIELDS,
  type DriveApplicant,
  type ShareApplicant,
  type ShareLinkDto,
  type ShareMaskableField,
} from '@tnp/shared';
import type { ShareLinkRow } from './share-links.repository.js';

/** Only known field names survive a read, so an old row can never widen what is shown. */
export const maskedFieldsOf = (stored: readonly string[]): ShareMaskableField[] =>
  SHARE_MASKABLE_FIELDS.filter((field) => stored.includes(field));

export const toShareLink = (row: ShareLinkRow): ShareLinkDto => ({
  id: row.id,
  driveId: row.driveId,
  maskedFields: maskedFieldsOf(row.maskedFields),
  expiresAt: row.expiresAt.toISOString(),
  revokedAt: row.revokedAt?.toISOString() ?? null,
  lastViewedAt: row.lastViewedAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
});

/**
 * An applicant as a share link shows them. A masked field is left out of the row entirely (so it
 * is null in the JSON), and T&P-only details such as round remarks are never copied across.
 */
export const toShareApplicant = (
  applicant: DriveApplicant,
  masked: ReadonlySet<ShareMaskableField>,
  roundNameById: ReadonlyMap<string, string>,
): ShareApplicant => ({
  id: applicant.id,
  name: masked.has('name') ? null : applicant.student.name,
  regNo: masked.has('regNo') ? null : applicant.student.regNo,
  cgpa: masked.has('cgpa') ? null : applicant.student.cgpa,
  departmentCode: applicant.student.departmentCode,
  status: applicant.status,
  currentRound: applicant.currentRoundId
    ? (roundNameById.get(applicant.currentRoundId) ?? null)
    : null,
});
