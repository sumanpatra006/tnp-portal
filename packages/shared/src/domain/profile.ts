import type { AcademicLevel, DocStatus, DocType, ProfileRequirement } from '../schemas/profile.js';

export type CompletenessInput = {
  cgpa: unknown;
  photoKey: string | null;
  academics: readonly { level: AcademicLevel }[];
  documents: readonly { type: DocType; status: DocStatus }[];
};

/**
 * Pure: what a profile still lacks before it can be submitted. A rejected document does not
 * count; one waiting for review does.
 */
export function profileCompleteness(p: CompletenessInput): {
  complete: boolean;
  missing: ProfileRequirement[];
} {
  const levels = new Set(p.academics.map((a) => a.level));
  const docs = new Set(p.documents.filter((d) => d.status !== 'REJECTED').map((d) => d.type));
  const checks: [ProfileRequirement, boolean][] = [
    ['TENTH', levels.has('TENTH')],
    ['TWELFTH_OR_DIPLOMA', levels.has('TWELFTH') || levels.has('DIPLOMA')],
    ['SEMESTER', levels.has('UG_SEMESTER')],
    ['CGPA', p.cgpa !== null && p.cgpa !== undefined],
    ['PHOTO', Boolean(p.photoKey)],
    ['TENTH_MARKSHEET', docs.has('TENTH_MARKSHEET')],
    [
      'TWELFTH_OR_DIPLOMA_MARKSHEET',
      docs.has('TWELFTH_MARKSHEET') || docs.has('DIPLOMA_MARKSHEET'),
    ],
  ];
  const missing = checks.filter(([, ok]) => !ok).map(([name]) => name);
  return { complete: missing.length === 0, missing };
}
