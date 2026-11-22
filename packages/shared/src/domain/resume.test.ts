import { describe, expect, it } from 'vitest';
import { resumeHash, toBullets, toResumeData, type ResumeInput } from './resume.js';

const base: ResumeInput = {
  name: 'Asha Verma',
  email: 'asha@college.test',
  phone: '+919876543210',
  department: {
    id: 'd',
    code: 'CSE',
    name: 'Computer Science and Engineering',
    degreeName: 'B.Tech in Computer Science and Engineering',
  },
  graduationYear: 2027,
  cgpa: 8.4,
  institution: { name: 'Sample Institute of Technology', cgpaScale: '10' },
  academics: [
    {
      id: 'a1',
      level: 'TENTH',
      semester: 0,
      scoreType: 'PERCENTAGE',
      score: 91.4,
      board: 'CBSE',
      passingYear: 2021,
      documentId: null,
    },
    {
      id: 'a2',
      level: 'TWELFTH',
      semester: 0,
      scoreType: 'PERCENTAGE',
      score: 88,
      board: 'State Board',
      passingYear: 2023,
      documentId: null,
    },
    {
      id: 'a3',
      level: 'UG_SEMESTER',
      semester: 1,
      scoreType: 'SGPA',
      score: 8.2,
      board: null,
      passingYear: 2024,
      documentId: null,
    },
  ],
  experiences: [
    {
      id: 'e1',
      type: 'INTERNSHIP',
      title: 'Software Engineering Intern',
      organisation: 'Example Labs',
      location: 'Pune',
      description: '- Built the billing page\n\n• Cut load time by 40%',
      startDate: '2026-05-15',
      endDate: '2026-07-15',
      technologies: [],
    },
    {
      id: 'e2',
      type: 'JOB',
      title: 'Teaching assistant',
      organisation: 'Sample Institute',
      location: null,
      description: null,
      startDate: '2026-08-01',
      endDate: null,
      technologies: [],
    },
  ],
  projects: [
    {
      id: 'p1',
      title: 'Bus planner',
      description: 'Plans routes.',
      techStack: ['Go', 'PostgreSQL'],
      repoUrl: null,
      liveUrl: null,
      startDate: '2025-08-01',
      endDate: '2025-11-30',
    },
  ],
  activities: [
    {
      id: 'v1',
      kind: 'POSITION_OF_RESPONSIBILITY',
      title: 'Technical secretary',
      organisation: 'Coding club',
      description: 'Ran weekly contests.',
      startDate: '2025-07-01',
      endDate: null,
    },
    {
      id: 'v2',
      kind: 'ACHIEVEMENT',
      title: 'Finalist',
      organisation: 'Sample hackathon',
      description: null,
      startDate: '2026-02-14',
      endDate: null,
    },
  ],
  certifications: [
    {
      id: 'c1',
      name: 'Cloud basics',
      issuer: 'Example Academy',
      issuedAt: '2026-03-10',
      credentialUrl: null,
      documentId: null,
    },
  ],
  skillLanguages: ['Java', 'Python'],
  skillFrameworks: [],
  skillTools: ['Git'],
  skillLibraries: [],
  skills: ['Public speaking'],
  linkedinUrl: 'https://www.linkedin.com/in/asha/',
  githubUrl: 'https://github.com/asha',
  portfolioUrl: null,
};

describe('toResumeData', () => {
  const data = toResumeData(base);
  const section = (title: string) => data.sections.find((s) => s.title === title);

  it('puts the sections in Jake’s order', () => {
    expect(data.sections.map((s) => s.title)).toEqual([
      'Education',
      'Experience',
      'Projects',
      'Leadership and Activities',
      'Certifications',
      'Technical Skills',
    ]);
  });

  it('builds the contact line: phone, email, then links without https://', () => {
    expect(data.contacts.map((c) => c.text)).toEqual([
      '+91 98765 43210',
      'asha@college.test',
      'linkedin.com/in/asha',
      'github.com/asha',
    ]);
  });

  it('lists the degree with CGPA, then 12th and 10th', () => {
    expect(section('Education')).toEqual({
      title: 'Education',
      kind: 'entries',
      entries: [
        {
          title: 'Sample Institute of Technology',
          when: 'Expected 2027',
          subtitle: 'B.Tech in Computer Science and Engineering',
          where: 'CGPA: 8.40 / 10',
          bullets: [],
        },
        { title: 'Class XII, State Board', when: '2023', subtitle: '88.00%', bullets: [] },
        { title: 'Class X, CBSE', when: '2021', subtitle: '91.40%', bullets: [] },
      ],
    });
  });

  it('orders experience newest first, with dates, place and bullets', () => {
    expect(section('Experience')).toMatchObject({
      entries: [
        { title: 'Teaching assistant', when: 'Aug 2026 – Present', bullets: [] },
        {
          title: 'Software Engineering Intern',
          when: 'May 2026 – Jul 2026',
          subtitle: 'Example Labs',
          where: 'Pune',
          bullets: ['Built the billing page', 'Cut load time by 40%'],
        },
      ],
    });
  });

  it('notes a project’s stack and ends achievements on their date', () => {
    expect(section('Projects')).toMatchObject({
      entries: [{ title: 'Bus planner', titleNote: 'Go, PostgreSQL', when: 'Aug 2025 – Nov 2025' }],
    });
    expect(section('Leadership and Activities')).toMatchObject({
      entries: [
        { title: 'Finalist', when: 'Feb 2026' },
        {
          title: 'Technical secretary',
          when: 'Jul 2025 – Present',
          bullets: ['Ran weekly contests.'],
        },
      ],
    });
  });

  it('prints only the skill groups that have skills', () => {
    expect(section('Technical Skills')).toEqual({
      title: 'Technical Skills',
      kind: 'lines',
      lines: [
        { label: 'Languages', value: 'Java, Python' },
        { label: 'Developer Tools', value: 'Git' },
        { label: 'Other', value: 'Public speaking' },
      ],
    });
  });

  it('leaves out empty sections and missing details', () => {
    const sparse = toResumeData({
      ...base,
      phone: null,
      cgpa: null,
      linkedinUrl: null,
      githubUrl: null,
      department: { ...base.department, degreeName: null },
      academics: [],
      experiences: [],
      projects: [],
      activities: [],
      certifications: [],
      skillLanguages: [],
      skillTools: [],
      skills: [],
    });
    expect(sparse.contacts).toEqual([
      { text: 'asha@college.test', href: 'mailto:asha@college.test' },
    ]);
    expect(sparse.sections).toEqual([
      {
        title: 'Education',
        kind: 'entries',
        entries: [
          {
            title: 'Sample Institute of Technology',
            when: 'Expected 2027',
            subtitle: 'Computer Science and Engineering',
            where: undefined,
            bullets: [],
          },
        ],
      },
    ]);
  });

  it('lists a diploma for lateral-entry students', () => {
    const diploma = toResumeData({
      ...base,
      academics: [
        {
          id: 'd1',
          level: 'DIPLOMA',
          semester: 0,
          scoreType: 'PERCENTAGE',
          score: 78.5,
          board: null,
          passingYear: 2024,
          documentId: null,
        },
      ],
    });
    expect(diploma.sections[0]).toMatchObject({
      entries: [{}, { title: 'Diploma', when: '2024', subtitle: '78.50%' }],
    });
  });
});

describe('toBullets', () => {
  it.each([
    [null, []],
    ['', []],
    ['One line', ['One line']],
    ['* first\r\n  - second\n\n•third', ['first', 'second', 'third']],
  ] as const)('%j', (text, bullets) => {
    expect(toBullets(text)).toEqual(bullets);
  });
});

describe('resumeHash', () => {
  it('is stable for equal data and changes with it', async () => {
    const a = await resumeHash(toResumeData(base));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await resumeHash(toResumeData(base))).toBe(a);
    expect(await resumeHash(toResumeData({ ...base, name: 'Asha V.' }))).not.toBe(a);
  });
});

describe('toResumeData edge cases', () => {
  it('prints one month for a same-month project, the end alone without a start, and other phones as typed', () => {
    const data = toResumeData({
      ...base,
      phone: '+14155550100',
      projects: [
        {
          ...base.projects[0]!,
          id: 'x1',
          title: 'Weekend build',
          startDate: '2026-01-03',
          endDate: '2026-01-04',
          techStack: [],
        },
        {
          ...base.projects[0]!,
          id: 'x2',
          title: 'Undated',
          startDate: null,
          endDate: '2025-03-01',
        },
        { ...base.projects[0]!, id: 'x3', title: 'Open', startDate: null, endDate: null },
      ],
      certifications: [{ ...base.certifications[0]!, issuedAt: null }],
    });
    expect(data.contacts[0]?.text).toBe('+14155550100');
    const projects = data.sections.find((s) => s.title === 'Projects');
    expect(projects).toMatchObject({
      entries: [
        { title: 'Weekend build', when: 'Jan 2026', titleNote: undefined },
        { title: 'Undated', when: 'Mar 2025' },
        { title: 'Open', when: undefined },
      ],
    });
    expect(data.sections.find((s) => s.title === 'Certifications')).toMatchObject({
      entries: [{ when: undefined }],
    });
  });
});
