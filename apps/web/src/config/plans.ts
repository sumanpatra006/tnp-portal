export type Plan = {
  id: string;
  name: string;
  summary: string;
  /** Per year, in paise; null until pricing is decided, shown as "Contact us". */
  pricePaise: number | null;
  limits: { label: string; value: string }[];
  /** What the plan includes, grouped by who uses it. */
  includes: { group: string; items: string[] }[];
};

// shortcut: one plan with open limits until pricing is decided; add tiers here then.
export const PLANS: Plan[] = [
  {
    id: 'institution',
    name: 'Institution',
    summary: 'Everything one college needs to run its placement season.',
    pricePaise: null,
    limits: [
      { label: 'Students', value: 'Set with you' },
      { label: 'T&P staff seats', value: 'Set with you' },
      { label: 'Drives per year', value: 'Set with you' },
    ],
    includes: [
      {
        group: 'Students',
        items: [
          'Registration through your allow-list',
          'One profile with document uploads',
          'Auto-generated resume',
          'Drive feed with eligibility reasons',
          'Application tracker and offer decisions',
        ],
      },
      {
        group: 'T&P cell',
        items: [
          'Document-level verification queue',
          'Company directory',
          'Drives with eligibility rules and a live eligible count',
          'Rounds, CSV shortlists and results',
          'Analytics, exports and drive share links',
          'Audit log',
        ],
      },
      {
        group: 'Recruiters',
        items: ['Invite-only access to their drives', 'Applicant resumes and round results'],
      },
      {
        group: 'College admin',
        items: ['Staff accounts and departments', 'Placement policy: offer limits and CTC tiers'],
      },
    ],
  },
];
