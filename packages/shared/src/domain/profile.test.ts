import { describe, expect, it } from 'vitest';
import {
  academicRecordInputSchema,
  activityInputSchema,
  indianMobileSchema,
  attachDocumentSchema,
  updateProfileSchema,
  type AcademicLevel,
  type DocStatus,
  type DocType,
} from '../schemas/profile.js';
import { profileCompleteness, type CompletenessInput } from './profile.js';

const levels = (...l: AcademicLevel[]) => l.map((level) => ({ level }));
const docs = (...d: [DocType, DocStatus][]) => d.map(([type, status]) => ({ type, status }));

const complete: CompletenessInput = {
  cgpa: '8.10',
  photoKey: 'c1/profile-photo/c2',
  academics: levels('TENTH', 'TWELFTH', 'UG_SEMESTER'),
  documents: docs(['TENTH_MARKSHEET', 'VERIFIED'], ['TWELFTH_MARKSHEET', 'PENDING']),
};

describe('profileCompleteness', () => {
  it('is complete with every requirement met', () => {
    expect(profileCompleteness(complete)).toEqual({ complete: true, missing: [] });
  });

  it('lists everything for an empty profile, in a stable order', () => {
    expect(
      profileCompleteness({ cgpa: null, photoKey: null, academics: [], documents: [] }).missing,
    ).toEqual([
      'TENTH',
      'TWELFTH_OR_DIPLOMA',
      'SEMESTER',
      'CGPA',
      'PHOTO',
      'TENTH_MARKSHEET',
      'TWELFTH_OR_DIPLOMA_MARKSHEET',
    ]);
  });

  it.each<[string, Partial<CompletenessInput>, string[]]>([
    ['no 10th', { academics: levels('TWELFTH', 'UG_SEMESTER') }, ['TENTH']],
    ['diploma instead of 12th', { academics: levels('TENTH', 'DIPLOMA', 'UG_SEMESTER') }, []],
    ['no 12th or diploma', { academics: levels('TENTH', 'UG_SEMESTER') }, ['TWELFTH_OR_DIPLOMA']],
    ['no semester', { academics: levels('TENTH', 'TWELFTH') }, ['SEMESTER']],
    ['no CGPA', { cgpa: null }, ['CGPA']],
    ['a CGPA of zero counts', { cgpa: 0 }, []],
    ['no photo', { photoKey: null }, ['PHOTO']],
    [
      'a rejected 10th marksheet',
      { documents: docs(['TENTH_MARKSHEET', 'REJECTED'], ['TWELFTH_MARKSHEET', 'VERIFIED']) },
      ['TENTH_MARKSHEET'],
    ],
    [
      'a diploma marksheet instead of 12th',
      { documents: docs(['TENTH_MARKSHEET', 'PENDING'], ['DIPLOMA_MARKSHEET', 'PENDING']) },
      [],
    ],
    [
      'only other documents',
      { documents: docs(['IDENTITY_CARD', 'VERIFIED'], ['CERTIFICATE', 'VERIFIED']) },
      ['TENTH_MARKSHEET', 'TWELFTH_OR_DIPLOMA_MARKSHEET'],
    ],
  ])('%s', (_label, change, missing) => {
    const result = profileCompleteness({ ...complete, ...change });
    expect(result.missing).toEqual(missing);
    expect(result.complete).toBe(missing.length === 0);
  });
});

describe('academicRecordInputSchema', () => {
  const tenth = { level: 'TENTH', scoreType: 'PERCENTAGE', score: 91.4, passingYear: 2021 };
  const sem = {
    level: 'UG_SEMESTER',
    semester: 3,
    scoreType: 'SGPA',
    score: 8.25,
    passingYear: 2025,
  };

  it('accepts a 10th result and a semester result', () => {
    expect(academicRecordInputSchema.parse(tenth).semester).toBe(0);
    expect(academicRecordInputSchema.safeParse(sem).success).toBe(true);
  });

  it.each([
    ['a 10th result as CGPA', { ...tenth, scoreType: 'CGPA', score: 9.2 }],
    ['a diploma result as CGPA', { ...tenth, level: 'DIPLOMA', scoreType: 'CGPA', score: 8 }],
    ['a semester without its number', { ...sem, semester: 0 }],
    ['a 10th result with a semester', { ...tenth, semester: 2 }],
    ['a semester as a percentage', { ...sem, scoreType: 'PERCENTAGE' }],
    ['a 12th result as SGPA', { ...tenth, level: 'TWELFTH', scoreType: 'SGPA', score: 8 }],
    ['a grade point over 10', { ...sem, score: 10.5 }],
    ['a percentage over 100', { ...tenth, score: 100.01 }],
    ['three decimals', { ...tenth, score: 91.123 }],
  ])('refuses %s', (_label, input) => {
    expect(academicRecordInputSchema.safeParse(input).success).toBe(false);
  });
});

describe('updateProfileSchema', () => {
  it('needs at least one field and de-duplicates skills', () => {
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
    expect(updateProfileSchema.parse({ skills: ['Java', 'java', ' SQL '] }).skills).toEqual([
      'java',
      'SQL',
    ]);
  });

  it('accepts only web links', () => {
    expect(updateProfileSchema.safeParse({ githubUrl: 'javascript:alert(1)' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ githubUrl: 'https://github.com/x' }).success).toBe(true);
  });
});

describe('attachDocumentSchema', () => {
  const key = 'cabc12345678/student-document/cxyz12345678';
  it('needs a semester exactly for semester marksheets', () => {
    expect(
      attachDocumentSchema.safeParse({ storageKey: key, type: 'SEMESTER_MARKSHEET' }).success,
    ).toBe(false);
    expect(
      attachDocumentSchema.safeParse({ storageKey: key, type: 'SEMESTER_MARKSHEET', semester: 4 })
        .success,
    ).toBe(true);
    expect(
      attachDocumentSchema.safeParse({ storageKey: key, type: 'TENTH_MARKSHEET', semester: 4 })
        .success,
    ).toBe(false);
    expect(attachDocumentSchema.safeParse({ storageKey: key, type: 'PROFILE_PHOTO' }).success).toBe(
      false,
    );
  });
});

describe('indianMobileSchema', () => {
  it.each([
    ['98765 43210', '+919876543210'],
    ['+91 98765-43210', '+919876543210'],
    ['09876543210', '+919876543210'],
    ['6000000000', '+916000000000'],
  ])('stores %s as %s', (input, stored) => {
    expect(indianMobileSchema.parse(input)).toBe(stored);
  });

  it.each(['12345', '5876543210', '+1 98765 43210', 'phone'])('refuses %s', (input) => {
    expect(indianMobileSchema.safeParse(input).success).toBe(false);
  });
});

describe('activityInputSchema', () => {
  it('needs only a kind and a title', () => {
    expect(
      activityInputSchema.safeParse({ kind: 'ACHIEVEMENT', title: 'Hackathon winner' }).success,
    ).toBe(true);
  });

  it('refuses an end before the start and an unknown kind', () => {
    const base = { kind: 'EXTRACURRICULAR', title: 'Debate club' };
    expect(
      activityInputSchema.safeParse({ ...base, startDate: '2025-06-01', endDate: '2025-01-01' })
        .success,
    ).toBe(false);
    expect(activityInputSchema.safeParse({ ...base, kind: 'HOBBY' }).success).toBe(false);
  });
});
