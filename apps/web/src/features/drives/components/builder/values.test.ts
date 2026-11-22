import type { DriveDto } from '@tnp/shared';
import { describe, expect, it } from 'vitest';
import { EMPTY_VALUES, fromDrive, toDriveInput, type BuilderValues } from './values';

const COMPANY = 'cjld2cjxh0000qzrmn831i7rn';
const filled: BuilderValues = {
  ...EMPTY_VALUES,
  companyId: COMPANY,
  title: 'Graduate Engineer',
  description: 'Build things.',
  roles: [{ title: 'SDE', ctcLpa: '12.4', stipendRupees: '', openings: '10' }],
  rules: { ...EMPTY_VALUES.rules, minCgpa: '7.5', minTenthPct: '60', graduationYears: ['2027'] },
  opensAt: '2026-12-02T10:00',
  closesAt: '2026-12-05T18:00',
  rounds: [{ name: 'Test', type: 'CODING', scheduledAt: '', venue: '' }],
};

describe('toDriveInput', () => {
  it('converts LPA to paise, blanks to no limit and local times to ISO', () => {
    const result = toDriveInput(filled);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.input).toMatchObject({
      companyId: COMPANY,
      jobProfiles: [{ title: 'SDE', ctcPaise: 124_000_000, stipendPaise: null, openings: 10 }],
      eligibility: { minCgpa: 7.5, minTenthPct: 60, graduationYears: [2027] },
      registrationOpensAt: new Date('2026-12-02T10:00').toISOString(),
      rounds: [{ name: 'Test', type: 'CODING', scheduledAt: null, venue: null }],
    });
    expect(result.input.eligibility).not.toHaveProperty('maxActiveBacklogs');
  });

  it('reads a stipend in rupees with Indian commas', () => {
    const result = toDriveInput({
      ...filled,
      type: 'INTERNSHIP',
      roles: [{ title: 'Intern', ctcLpa: '', stipendRupees: '25,000', openings: '' }],
    });
    expect(result.ok && result.input.jobProfiles[0]?.stipendPaise).toBe(2_500_000);
  });

  it.each<[string, Partial<BuilderValues>, string]>([
    [
      'a CTC that is not in lakhs',
      { roles: [{ ...filled.roles[0]!, ctcLpa: '12.345' }] },
      'roles.0.ctcLpa',
    ],
    [
      'a stipend with paise',
      { roles: [{ ...filled.roles[0]!, stipendRupees: '250.50' }] },
      'roles.0.stipendRupees',
    ],
    ['a CGPA over 10', { rules: { ...filled.rules, minCgpa: '10.5' } }, 'rules.minCgpa'],
    [
      'a word for a number',
      { rules: { ...filled.rules, maxGapYears: 'one' } },
      'rules.maxGapYears',
    ],
    ['no company', { companyId: '' }, 'companyId'],
    ['closing before opening', { closesAt: '2026-12-01T10:00' }, 'closesAt'],
    [
      'a round without a name',
      { rounds: [{ name: '', type: 'HR', scheduledAt: '', venue: '' }] },
      'rounds.0.name',
    ],
  ])('puts %s on its field', (_label, change, field) => {
    const result = toDriveInput({ ...filled, ...change });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors)).toContain(field);
  });
});

describe('fromDrive', () => {
  it('round-trips a saved drive', () => {
    const result = toDriveInput(filled);
    if (!result.ok) throw new Error('expected a valid drive');
    const i = result.input;
    const drive: DriveDto = {
      id: 'd1',
      title: i.title,
      company: { id: COMPANY, name: 'Co' },
      type: i.type,
      mode: i.mode,
      location: null,
      status: 'DRAFT',
      registrationOpensAt: i.registrationOpensAt ?? null,
      registrationClosesAt: i.registrationClosesAt ?? null,
      updatedAt: '',
      createdAt: '',
      description: i.description ?? null,
      eligibility: i.eligibility,
      externalTestLink: null,
      jobProfiles: i.jobProfiles.map((p, n) => ({
        id: `p${n}`,
        title: p.title,
        ctcPaise: p.ctcPaise ?? null,
        stipendPaise: p.stipendPaise ?? null,
        openings: p.openings ?? null,
      })),
      rounds: i.rounds.map((r, n) => ({
        id: `r${n}`,
        sequence: n + 1,
        name: r.name,
        type: r.type,
        scheduledAt: r.scheduledAt ?? null,
        venue: r.venue ?? null,
        isFinal: true,
      })),
      events: [],
    };
    expect(fromDrive(drive)).toEqual(filled);
  });
});
