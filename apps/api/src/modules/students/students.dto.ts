import type {
  AcademicRecord,
  Activity,
  Certification,
  Document,
  Experience,
  Prisma,
  Project,
} from '@tnp/db';
import { profileCompleteness, type StudentProfileDto } from '@tnp/shared';
import type { FullProfile } from './students.repository.js';

/** A DATE column as YYYY-MM-DD; it is stored at UTC midnight. */
export const toDay = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
/** YYYY-MM-DD as the Date Prisma stores in a DATE column; null and undefined pass through. */
export const fromDay = (day: string | null | undefined) =>
  typeof day === 'string' ? new Date(`${day}T00:00:00Z`) : day;

const num = (d: Prisma.Decimal) => d.toNumber();

export const toAcademic = (a: AcademicRecord) => ({
  id: a.id,
  level: a.level,
  semester: a.semester,
  scoreType: a.scoreType,
  score: num(a.score),
  board: a.board,
  passingYear: a.passingYear,
  documentId: a.documentId,
});

export const toDocument = (d: Document) => ({
  id: d.id,
  type: d.type,
  semester: d.semester,
  storageKey: d.storageKey,
  fileName: d.fileName,
  mimeType: d.mimeType,
  sizeBytes: d.sizeBytes,
  status: d.status,
  rejectionReason: d.rejectionReason,
  uploadedAt: d.uploadedAt.toISOString(),
});

export const toExperience = (e: Experience) => ({
  id: e.id,
  type: e.type,
  title: e.title,
  organisation: e.organisation,
  location: e.location,
  description: e.description,
  startDate: toDay(e.startDate) ?? '',
  endDate: toDay(e.endDate),
  technologies: e.technologies,
});

export const toProject = (p: Project) => ({
  id: p.id,
  title: p.title,
  description: p.description,
  techStack: p.techStack,
  repoUrl: p.repoUrl,
  liveUrl: p.liveUrl,
  startDate: toDay(p.startDate),
  endDate: toDay(p.endDate),
});

export const toActivity = (a: Activity) => ({
  id: a.id,
  kind: a.kind,
  title: a.title,
  organisation: a.organisation,
  description: a.description,
  startDate: toDay(a.startDate),
  endDate: toDay(a.endDate),
});

export const toCertification = (c: Certification) => ({
  id: c.id,
  name: c.name,
  issuer: c.issuer,
  issuedAt: toDay(c.issuedAt),
  credentialUrl: c.credentialUrl,
  documentId: c.documentId,
});

export function toProfile(
  p: FullProfile,
  review: Pick<StudentProfileDto, 'reviewComment' | 'changeRequests'>,
): StudentProfileDto {
  return {
    id: p.id,
    regNo: p.regNo,
    name: p.user.name,
    email: p.user.email,
    phone: p.user.phone,
    department: p.department,
    graduationYear: p.graduationYear,
    gender: p.gender,
    dateOfBirth: toDay(p.dateOfBirth),
    photoKey: p.photoKey,
    cgpa: p.cgpa ? num(p.cgpa) : null,
    activeBacklogs: p.activeBacklogs,
    totalBacklogs: p.totalBacklogs,
    gapYears: p.gapYears,
    skillLanguages: p.skillLanguages,
    skillFrameworks: p.skillFrameworks,
    skillTools: p.skillTools,
    skillLibraries: p.skillLibraries,
    skills: p.skills,
    linkedinUrl: p.linkedinUrl,
    githubUrl: p.githubUrl,
    portfolioUrl: p.portfolioUrl,
    verificationStatus: p.verificationStatus,
    submittedAt: p.submittedAt?.toISOString() ?? null,
    verifiedAt: p.verifiedAt?.toISOString() ?? null,
    ...review,
    placementStatus: p.placementStatus,
    profileCompleted: p.profileCompleted,
    missing: profileCompleteness(p).missing,
    academics: p.academics.map(toAcademic),
    documents: p.documents.map(toDocument),
    experiences: p.experiences.map(toExperience),
    projects: p.projects.map(toProject),
    activities: p.activities.map(toActivity),
    certifications: p.certifications.map(toCertification),
    updatedAt: p.updatedAt.toISOString(),
  };
}
