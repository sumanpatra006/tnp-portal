/** The placeholders a company email may use. */
export const MERGE_FIELDS = ['companyName', 'driveTitle'] as const;
export type MergeField = (typeof MERGE_FIELDS)[number];

const PLACEHOLDER = /\{([A-Za-z]+)\}/g;

/** Pure: placeholders in `text` that are not merge fields (a typo would otherwise be sent as is). */
export function unknownMergeFields(text: string): string[] {
  const names = [...text.matchAll(PLACEHOLDER)].map((m) => m[1] ?? '');
  return [...new Set(names.filter((n) => !(MERGE_FIELDS as readonly string[]).includes(n)))];
}

/** Pure: `text` with each merge field replaced by its value. */
export function mergeFields(text: string, values: Record<MergeField, string>): string {
  return text.replace(PLACEHOLDER, (whole, name: string) =>
    name in values ? values[name as MergeField] : whole,
  );
}

/** Starting points T&P can edit before sending; they are text, not something sent on their own. */
export const COMPANY_EMAIL_TEMPLATES = [
  {
    id: 'invitation',
    label: 'Invite to recruit on campus',
    subject: 'Campus recruitment: {driveTitle}',
    body: 'Dear {companyName} team,\n\nWe would like to invite you to recruit at our college through the drive "{driveTitle}". Please let us know which dates suit you.\n\nRegards,\nTraining & Placement Cell',
  },
  {
    id: 'schedule',
    label: 'Share the schedule',
    subject: 'Schedule for {driveTitle}',
    body: 'Dear {companyName} team,\n\nHere is the schedule we have planned for "{driveTitle}". Please confirm it or suggest changes.\n\nRegards,\nTraining & Placement Cell',
  },
  {
    id: 'follow-up',
    label: 'Follow up',
    subject: 'Following up: {driveTitle}',
    body: 'Dear {companyName} team,\n\nWe are following up on "{driveTitle}". Could you share an update when you can?\n\nRegards,\nTraining & Placement Cell',
  },
] as const;
