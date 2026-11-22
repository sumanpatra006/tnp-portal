import type { StudentProfileDto } from '../schemas/profile.js';

/** Bump when the template's layout changes, so every resume renders again. */
export const RESUME_TEMPLATE_VERSION = 1;

/** One block of a section: bold title and date on top, italic subtitle and place below. */
export type ResumeEntry = {
  title: string;
  /** Printed after the title in italics, e.g. a project's stack. */
  titleNote?: string;
  /** Right of the title, usually dates. */
  when?: string;
  subtitle?: string;
  /** Right of the subtitle, usually a place or a score. */
  where?: string;
  bullets: string[];
};

export type ResumeSection =
  | { title: string; kind: 'entries'; entries: ResumeEntry[] }
  | { title: string; kind: 'lines'; lines: { label: string; value: string }[] };

export type ResumeData = {
  name: string;
  /** Phone, email and links, in that order, as printed. */
  contacts: { text: string; href?: string }[];
  sections: ResumeSection[];
};

export type ResumeInput = Pick<
  StudentProfileDto,
  | 'name'
  | 'email'
  | 'phone'
  | 'department'
  | 'graduationYear'
  | 'cgpa'
  | 'academics'
  | 'experiences'
  | 'projects'
  | 'activities'
  | 'certifications'
  | 'skillLanguages'
  | 'skillFrameworks'
  | 'skillTools'
  | 'skillLibraries'
  | 'skills'
  | 'linkedinUrl'
  | 'githubUrl'
  | 'portfolioUrl'
> & {
  institution: { name: string; cgpaScale: string };
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2025-06-15" → "Jun 2025", read from the text so no time zone can shift it. */
const month = (day: string) => `${MONTHS[Number(day.slice(5, 7)) - 1] ?? ''} ${day.slice(0, 4)}`;

const period = (start: string | null, end: string | null, ongoing = true) => {
  if (!start) return end ? month(end) : undefined;
  if (end) return month(start) === month(end) ? month(start) : `${month(start)} – ${month(end)}`;
  return ongoing ? `${month(start)} – Present` : month(start);
};

/** Each non-empty line of a description, without a typed bullet mark in front. */
export const toBullets = (text: string | null) =>
  (text ?? '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]\s*)+/, '').trim())
    .filter(Boolean);

/** "https://www.linkedin.com/in/asha/" → "linkedin.com/in/asha". */
const bareLink = (url: string) => url.replace(/^https?:\/\/(?:www\.)?/, '').replace(/\/$/, '');

/** "+919876543210" → "+91 98765 43210". */
const phoneText = (phone: string) =>
  phone.startsWith('+91') && phone.length === 13
    ? `+91 ${phone.slice(3, 8)} ${phone.slice(8)}`
    : phone;

const byStartDesc = <T extends { startDate: string | null }>(items: readonly T[]) =>
  [...items].sort((a, b) => (b.startDate ?? '').localeCompare(a.startDate ?? ''));

const two = (n: number) => n.toFixed(2);

/**
 * Pure: the resume for a profile, in the order of Jake's resume: Education, Experience,
 * Projects, Leadership and Activities, Certifications, Technical Skills. Empty sections are
 * left out; description lines become bullets.
 */
export function toResumeData(p: ResumeInput): ResumeData {
  const contacts: ResumeData['contacts'] = [];
  if (p.phone) contacts.push({ text: phoneText(p.phone), href: `tel:${p.phone}` });
  contacts.push({ text: p.email, href: `mailto:${p.email}` });
  for (const url of [p.linkedinUrl, p.githubUrl, p.portfolioUrl]) {
    if (url) contacts.push({ text: bareLink(url), href: url });
  }

  const sections: ResumeSection[] = [];

  const scale = Number(p.institution.cgpaScale);
  const education: ResumeEntry[] = [
    {
      title: p.institution.name,
      when: `Expected ${p.graduationYear}`,
      subtitle: p.department.degreeName ?? p.department.name,
      where: p.cgpa === null ? undefined : `CGPA: ${two(p.cgpa)} / ${scale}`,
      bullets: [],
    },
  ];
  const school = (level: 'TWELFTH' | 'DIPLOMA' | 'TENTH', name: string) => {
    const r = p.academics.find((a) => a.level === level);
    if (!r) return;
    education.push({
      title: r.board ? `${name}, ${r.board}` : name,
      when: String(r.passingYear),
      subtitle:
        r.scoreType === 'PERCENTAGE' ? `${two(r.score)}%` : `${two(r.score)} ${r.scoreType}`,
      bullets: [],
    });
  };
  school('TWELFTH', 'Class XII');
  school('DIPLOMA', 'Diploma');
  school('TENTH', 'Class X');
  sections.push({ title: 'Education', kind: 'entries', entries: education });

  if (p.experiences.length > 0) {
    sections.push({
      title: 'Experience',
      kind: 'entries',
      entries: byStartDesc(p.experiences).map((e) => ({
        title: e.title,
        when: period(e.startDate, e.endDate),
        subtitle: e.organisation,
        where: e.location ?? undefined,
        bullets: toBullets(e.description),
      })),
    });
  }

  if (p.projects.length > 0) {
    sections.push({
      title: 'Projects',
      kind: 'entries',
      entries: byStartDesc(p.projects).map((x) => ({
        title: x.title,
        titleNote: x.techStack.length > 0 ? x.techStack.join(', ') : undefined,
        when: period(x.startDate, x.endDate, false),
        bullets: toBullets(x.description),
      })),
    });
  }

  if (p.activities.length > 0) {
    sections.push({
      title: 'Leadership and Activities',
      kind: 'entries',
      entries: byStartDesc(p.activities).map((a) => ({
        title: a.title,
        when: period(a.startDate, a.endDate, a.kind === 'POSITION_OF_RESPONSIBILITY'),
        subtitle: a.organisation ?? undefined,
        bullets: toBullets(a.description),
      })),
    });
  }

  if (p.certifications.length > 0) {
    sections.push({
      title: 'Certifications',
      kind: 'entries',
      entries: [...p.certifications]
        .sort((a, b) => (b.issuedAt ?? '').localeCompare(a.issuedAt ?? ''))
        .map((c) => ({
          title: c.name,
          when: c.issuedAt ? month(c.issuedAt) : undefined,
          subtitle: c.issuer,
          bullets: [],
        })),
    });
  }

  const skillLines = (
    [
      ['Languages', p.skillLanguages],
      ['Frameworks', p.skillFrameworks],
      ['Developer Tools', p.skillTools],
      ['Libraries', p.skillLibraries],
      ['Other', p.skills],
    ] as const
  )
    .filter(([, list]) => list.length > 0)
    .map(([label, list]) => ({ label, value: list.join(', ') }));
  if (skillLines.length > 0) {
    sections.push({ title: 'Technical Skills', kind: 'lines', lines: skillLines });
  }

  return { name: p.name, contacts, sections };
}

/**
 * SHA-256 (hex) of the resume and the template version: equal hashes render equal PDFs, so a
 * stored file can be reused. Works in browsers and Node (Web Crypto).
 */
export async function resumeHash(data: ResumeData): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify({ v: RESUME_TEMPLATE_VERSION, data }));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
