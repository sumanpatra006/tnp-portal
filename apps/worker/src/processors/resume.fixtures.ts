import type { ResumeInput } from '@tnp/shared';

// Made-up students shaped like the seeded demo profiles, for the resume golden tests.

const institution = { name: 'Demo College of Engineering', cgpaScale: '10' };
const cse = {
  id: 'dept-cse',
  code: 'CSE',
  name: 'Computer Science and Engineering',
  degreeName: 'B.Tech in Computer Science and Engineering',
};
const result = (
  level: 'TENTH' | 'TWELFTH' | 'DIPLOMA',
  score: number,
  board: string,
  passingYear: number,
) => ({
  id: `r-${level}`,
  level,
  semester: 0,
  scoreType: 'PERCENTAGE' as const,
  score,
  board,
  passingYear,
  documentId: null,
});

/** CSE, internship, project, activities, certification and every skill group. */
export const fullCse: ResumeInput = {
  name: 'Aarav Mehta',
  email: 'demo2026001@demo-college.test',
  phone: '+919000000001',
  department: cse,
  graduationYear: 2027,
  cgpa: 8.42,
  institution,
  academics: [result('TENTH', 91.4, 'CBSE', 2021), result('TWELFTH', 88, 'State Board', 2023)],
  experiences: [
    {
      id: 'e1',
      type: 'INTERNSHIP',
      title: 'Summer intern',
      organisation: 'Example Labs Pvt Ltd',
      location: 'Bengaluru',
      description:
        'Built internal reporting screens used by the support team.\nCut a slow report from 40 s to 4 s.',
      startDate: '2026-05-15',
      endDate: '2026-07-15',
      technologies: ['SQL', 'React'],
    },
  ],
  projects: [
    {
      id: 'p1',
      title: 'Campus bus tracker',
      description:
        'Built with a team of three as a course project.\nWrote the data layer and its tests.',
      techStack: ['Java', 'SQL'],
      repoUrl: null,
      liveUrl: null,
      startDate: '2025-08-01',
      endDate: '2025-11-30',
    },
  ],
  activities: [
    {
      id: 'a1',
      kind: 'POSITION_OF_RESPONSIBILITY',
      title: 'Technical secretary',
      organisation: 'Coding club',
      description: 'Ran weekly practice contests for 120 members.',
      startDate: '2025-07-01',
      endDate: '2026-06-30',
    },
    {
      id: 'a2',
      kind: 'ACHIEVEMENT',
      title: 'Finalist',
      organisation: 'Sample inter-college hackathon',
      description: null,
      startDate: '2026-02-14',
      endDate: null,
    },
  ],
  certifications: [
    {
      id: 'c1',
      name: 'Foundations course',
      issuer: 'Example Academy',
      issuedAt: '2026-03-10',
      credentialUrl: null,
      documentId: null,
    },
  ],
  skillLanguages: ['Java', 'Python', 'SQL'],
  skillFrameworks: ['React', 'Spring Boot'],
  skillTools: ['Git', 'Docker'],
  skillLibraries: ['pandas'],
  skills: [],
  linkedinUrl: 'https://www.linkedin.com/in/demo2026001',
  githubUrl: 'https://github.com/demo2026001',
  portfolioUrl: null,
};

/** A lateral-entry diploma student in mechanical engineering. */
export const diplomaMech: ResumeInput = {
  name: 'Fatima Shaikh',
  email: 'demo2026006@demo-college.test',
  phone: '+919000000006',
  department: {
    id: 'dept-me',
    code: 'ME',
    name: 'Mechanical Engineering',
    degreeName: 'B.Tech in Mechanical Engineering',
  },
  graduationYear: 2027,
  cgpa: 7.1,
  institution,
  academics: [
    result('TENTH', 75, 'CBSE', 2021),
    result('DIPLOMA', 79.5, 'State Board of Technical Education', 2024),
  ],
  experiences: [],
  projects: [
    {
      id: 'p1',
      title: 'Solar dryer prototype',
      description: 'Designed the frame in SolidWorks.\nTested airflow at three loads.',
      techStack: ['SolidWorks', 'ANSYS'],
      repoUrl: null,
      liveUrl: null,
      startDate: '2025-08-01',
      endDate: '2025-11-30',
    },
  ],
  activities: [],
  certifications: [],
  skillLanguages: ['Python'],
  skillFrameworks: [],
  skillTools: ['AutoCAD', 'SolidWorks', 'ANSYS'],
  skillLibraries: [],
  skills: [],
  linkedinUrl: null,
  githubUrl: null,
  portfolioUrl: null,
};

/** Just the required profile: no phone, links, experience, projects or skills. */
export const sparse: ResumeInput = {
  ...diplomaMech,
  name: 'Kabir Rao',
  email: 'demo2026010@demo-college.test',
  phone: null,
  department: cse,
  cgpa: 6.9,
  academics: [result('TENTH', 70, 'CBSE', 2021), result('TWELFTH', 72, 'State Board', 2023)],
  projects: [],
  skillLanguages: [],
  skillTools: [],
};
