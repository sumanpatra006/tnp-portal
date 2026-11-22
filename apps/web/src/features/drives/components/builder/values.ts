import { createDriveSchema, lpaToPaise, type CreateDriveInput, type DriveDto } from '@tnp/shared';
import { format } from 'date-fns';

/** Form fields as typed: numbers as text, blank meaning "no limit", times in local time. */
export type RoleValues = { title: string; ctcLpa: string; stipendRupees: string; openings: string };
export type RoundValues = { name: string; type: string; scheduledAt: string; venue: string };
export const NUMBER_RULES = [
  'minCgpa',
  'minTenthPct',
  'minTwelfthPct',
  'minDiplomaPct',
  'maxActiveBacklogs',
  'maxTotalBacklogs',
  'maxGapYears',
] as const;
export type NumberRule = (typeof NUMBER_RULES)[number];
export type RuleValues = Record<NumberRule, string> & {
  allowedDepartmentIds: string[];
  graduationYears: string[];
  genders: string[];
};

export type BuilderValues = {
  companyId: string;
  title: string;
  description: string;
  type: string;
  mode: string;
  location: string;
  externalTestLink: string;
  roles: RoleValues[];
  rules: RuleValues;
  opensAt: string;
  closesAt: string;
  rounds: RoundValues[];
};

export const emptyRole = (): RoleValues => ({
  title: '',
  ctcLpa: '',
  stipendRupees: '',
  openings: '',
});
export const emptyRound = (): RoundValues => ({
  name: '',
  type: 'TECHNICAL',
  scheduledAt: '',
  venue: '',
});

export const EMPTY_VALUES: BuilderValues = {
  companyId: '',
  title: '',
  description: '',
  type: 'FULL_TIME',
  mode: 'ON_CAMPUS',
  location: '',
  externalTestLink: '',
  roles: [],
  rules: {
    minCgpa: '',
    minTenthPct: '',
    minTwelfthPct: '',
    minDiplomaPct: '',
    maxActiveBacklogs: '',
    maxTotalBacklogs: '',
    maxGapYears: '',
    allowedDepartmentIds: [],
    graduationYears: [],
    genders: [],
  },
  opensAt: '',
  closesAt: '',
  rounds: [],
};

const PAISE_PER_LPA = 10_000_000;
/** `datetime-local` value in this browser's time zone. */
export const toLocalInput = (iso: string | null) =>
  iso ? format(new Date(iso), "yyyy-MM-dd'T'HH:mm") : '';
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);
const text = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v));

export function fromDrive(d: DriveDto): BuilderValues {
  const r = d.eligibility;
  return {
    companyId: d.company.id,
    title: d.title,
    description: d.description ?? '',
    type: d.type,
    mode: d.mode,
    location: d.location ?? '',
    externalTestLink: d.externalTestLink ?? '',
    roles: d.jobProfiles.map((p) => ({
      title: p.title,
      // Paise to LPA as typed: whole paise per lakh, so the division is exact enough to print.
      ctcLpa: p.ctcPaise === null ? '' : String(p.ctcPaise / PAISE_PER_LPA),
      stipendRupees: p.stipendPaise === null ? '' : String(p.stipendPaise / 100),
      openings: text(p.openings),
    })),
    rules: {
      minCgpa: text(r.minCgpa),
      minTenthPct: text(r.minTenthPct),
      minTwelfthPct: text(r.minTwelfthPct),
      minDiplomaPct: text(r.minDiplomaPct),
      maxActiveBacklogs: text(r.maxActiveBacklogs),
      maxTotalBacklogs: text(r.maxTotalBacklogs),
      maxGapYears: text(r.maxGapYears),
      allowedDepartmentIds: r.allowedDepartmentIds ?? [],
      graduationYears: (r.graduationYears ?? []).map(String),
      genders: r.genders ?? [],
    },
    opensAt: toLocalInput(d.registrationOpensAt),
    closesAt: toLocalInput(d.registrationClosesAt),
    rounds: d.rounds.map((x) => ({
      name: x.name,
      type: x.type,
      scheduledAt: toLocalInput(x.scheduledAt),
      venue: x.venue ?? '',
    })),
  };
}

/** Form field for an API path, e.g. jobProfiles.0.ctcPaise → roles.0.ctcLpa. */
export function fieldFor(path: readonly PropertyKey[]): string {
  const [head, ...rest] = path.map(String);
  if (head === 'jobProfiles') {
    const [i, key] = rest;
    const field =
      key === 'ctcPaise' ? 'ctcLpa' : key === 'stipendPaise' ? 'stipendRupees' : (key ?? 'title');
    return `roles.${i}.${field}`;
  }
  if (head === 'eligibility') return `rules.${rest[0] ?? ''}`;
  if (head === 'registrationOpensAt') return 'opensAt';
  if (head === 'registrationClosesAt') return 'closesAt';
  return [head, ...rest].join('.');
}

export type Converted =
  { ok: true; input: CreateDriveInput } | { ok: false; errors: Record<string, string> };

/** The API payload for the form, checked with the shared schema; field errors when it fails. */
export function toDriveInput(v: BuilderValues): Converted {
  const errors: Record<string, string> = {};
  const num = (field: string, raw: string) => {
    const s = raw.trim();
    if (!s) return undefined;
    const n = Number(s);
    if (!Number.isFinite(n)) errors[field] = 'Enter a number, or leave it empty for no limit.';
    return n;
  };
  const rules: Record<string, unknown> = {};
  for (const key of NUMBER_RULES) {
    const n = num(`rules.${key}`, v.rules[key]);
    if (n !== undefined) rules[key] = n;
  }
  if (v.rules.allowedDepartmentIds.length)
    rules.allowedDepartmentIds = v.rules.allowedDepartmentIds;
  if (v.rules.graduationYears.length) rules.graduationYears = v.rules.graduationYears.map(Number);
  if (v.rules.genders.length) rules.genders = v.rules.genders;

  const jobProfiles = v.roles.map((r, i) => {
    let ctcPaise: number | null = null;
    if (r.ctcLpa.trim()) {
      ctcPaise = lpaToPaise(r.ctcLpa);
      if (ctcPaise === null) errors[`roles.${i}.ctcLpa`] = 'Enter the CTC in lakhs, like 12.5.';
    }
    let stipendPaise: number | null = null;
    const rupees = r.stipendRupees.replace(/[,\s]/g, '');
    if (rupees) {
      if (/^\d{1,9}$/.test(rupees)) stipendPaise = Number(rupees) * 100;
      else errors[`roles.${i}.stipendRupees`] = 'Enter whole rupees a month, like 25000.';
    }
    return {
      title: r.title,
      ctcPaise,
      stipendPaise,
      openings: r.openings.trim() ? (num(`roles.${i}.openings`, r.openings) ?? null) : null,
    };
  });

  const payload = {
    companyId: v.companyId,
    title: v.title,
    description: v.description.trim() || null,
    type: v.type,
    mode: v.mode,
    location: v.location.trim() || null,
    externalTestLink: v.externalTestLink.trim() || null,
    eligibility: rules,
    registrationOpensAt: fromLocalInput(v.opensAt),
    registrationClosesAt: fromLocalInput(v.closesAt),
    jobProfiles,
    rounds: v.rounds.map((r) => ({
      name: r.name,
      type: r.type,
      scheduledAt: fromLocalInput(r.scheduledAt),
      venue: r.venue.trim() || null,
    })),
  };
  const parsed = createDriveSchema.safeParse(payload);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = fieldFor(issue.path);
      errors[field] ??= field === 'companyId' ? 'Choose a company.' : issue.message;
    }
  }
  if (Object.keys(errors).length > 0 || !parsed.success) return { ok: false, errors };
  return { ok: true, input: parsed.data };
}
