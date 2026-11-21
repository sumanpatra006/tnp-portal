import { eligibilityRuleSchema, type DriveDto, type DriveListItem } from '@tnp/shared';
import type { DriveRow } from './drives.repository.js';

const iso = (d: Date | null) => d?.toISOString() ?? null;
// Paise stay integers; BigInt only because a CTC can pass the 32-bit range.
const paise = (v: bigint | null) => (v === null ? null : Number(v));

type Core = Pick<
  DriveRow,
  | 'id'
  | 'title'
  | 'company'
  | 'type'
  | 'mode'
  | 'location'
  | 'status'
  | 'registrationOpensAt'
  | 'registrationClosesAt'
  | 'updatedAt'
>;

const core = (row: Core) => ({
  id: row.id,
  title: row.title,
  company: row.company,
  type: row.type,
  mode: row.mode,
  location: row.location,
  status: row.status,
  registrationOpensAt: iso(row.registrationOpensAt),
  registrationClosesAt: iso(row.registrationClosesAt),
  updatedAt: row.updatedAt.toISOString(),
});

export const toDriveListItem = (
  row: Core & { jobProfiles: { ctcPaise: bigint | null }[] },
): DriveListItem => {
  const ctcs = row.jobProfiles.flatMap((p) => (p.ctcPaise === null ? [] : [Number(p.ctcPaise)]));
  return {
    ...core(row),
    roleCount: row.jobProfiles.length,
    maxCtcPaise: ctcs.length ? Math.max(...ctcs) : null,
  };
};

export const toDrive = (row: DriveRow): DriveDto => ({
  ...core(row),
  description: row.description,
  // Validated on every write; parsed so a stored shape never leaks unchecked.
  eligibility: eligibilityRuleSchema.parse(row.eligibility),
  externalTestLink: row.externalTestLink,
  jobProfiles: row.jobProfiles.map((p) => ({
    id: p.id,
    title: p.title,
    ctcPaise: paise(p.ctcPaise),
    stipendPaise: paise(p.stipendPaise),
    openings: p.openings,
  })),
  rounds: row.rounds.map((r) => ({
    id: r.id,
    sequence: r.sequence,
    name: r.name,
    type: r.type,
    scheduledAt: iso(r.scheduledAt),
    venue: r.venue,
    isFinal: r.isFinal,
  })),
  events: row.events.map((e) => ({
    event: e.event,
    fromStatus: e.fromStatus,
    toStatus: e.toStatus,
    actorId: e.actorId,
    createdAt: e.createdAt.toISOString(),
  })),
  createdAt: row.createdAt.toISOString(),
});
