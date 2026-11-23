import type { TenantPrisma } from '@tnp/db';
import {
  LOCKED_PROFILE_FIELDS,
  profileCompleteness,
  schoolPercentages,
  type EligibilityProfile,
  type AcademicRecordInput,
  type AttachDocumentInput,
  type CertificationInput,
  type ExperienceInput,
  type ProjectInput,
  type ActivityInput,
  type Audience,
  type Role,
  type UpdateProfileInput,
} from '@tnp/shared';
import { AppError } from '../../utils/AppError.js';
import type { FilesService } from '../files/files.service.js';
import type { SettingsService } from '../institutions/settings.service.js';
import type { VerificationService } from '../verification/verification.service.js';
import { fromDay, toProfile } from './students.dto.js';
import type { TenantTx } from '../../utils/db.js';
import {
  createStudentsRepository,
  recordAcceptance,
  type EligibilityRow,
  type FullProfile,
} from './students.repository.js';

type Actor = { id: string; role: Role; institutionId: string | null };
type Db = TenantPrisma;

const notFound = (what: string) => new AppError('NOT_FOUND', 404, `${what} not found.`);
const locked = (fields?: string[]) =>
  new AppError(
    'FIELD_LOCKED',
    409,
    'This is verified. Raise a change request to change it.',
    fields ? { fields } : undefined,
  );
const invalid = (field: string, message: string) =>
  new AppError('VALIDATION_FAILED', 400, message, [{ path: field, message }]);
const duplicate = () =>
  new AppError('CONFLICT', 409, 'You have already added this, or that document is in use.');

/** Unwraps a guarded repository write: missing → 404, unique clash → 409. */
function written<T>(result: T | null | 'duplicate', what: string): T {
  if (result === 'duplicate') throw duplicate();
  if (result === null) throw notFound(what);
  return result;
}

const experienceData = (i: ExperienceInput) => ({
  type: i.type,
  title: i.title,
  organisation: i.organisation,
  location: i.location ?? null,
  description: i.description ?? null,
  startDate: fromDay(i.startDate) as Date,
  endDate: fromDay(i.endDate) ?? null,
  technologies: i.technologies,
});
const projectData = (i: ProjectInput) => ({
  title: i.title,
  description: i.description ?? null,
  techStack: i.techStack,
  repoUrl: i.repoUrl ?? null,
  liveUrl: i.liveUrl ?? null,
  startDate: fromDay(i.startDate) ?? null,
  endDate: fromDay(i.endDate) ?? null,
});
const activityData = (i: ActivityInput) => ({
  kind: i.kind,
  title: i.title,
  organisation: i.organisation ?? null,
  description: i.description ?? null,
  startDate: fromDay(i.startDate) ?? null,
  endDate: fromDay(i.endDate) ?? null,
});
const certificationData = (i: CertificationInput) => ({
  name: i.name,
  issuer: i.issuer,
  issuedAt: fromDay(i.issuedAt) ?? null,
  credentialUrl: i.credentialUrl ?? null,
  documentId: i.documentId ?? null,
});
const academicData = (i: AcademicRecordInput) => ({
  level: i.level,
  semester: i.semester,
  scoreType: i.scoreType,
  score: i.score.toFixed(2),
  board: i.board ?? null,
  passingYear: i.passingYear,
  documentId: i.documentId ?? null,
});

/** A student's own profile. Every method works on the signed-in student's profile only. */
const forEligibility = (r: EligibilityRow) => ({
  id: r.id,
  userId: r.userId,
  placementStatus: r.placementStatus,
  verified: r.verificationStatus === 'VERIFIED',
  emailVerified: r.user.emailVerifiedAt !== null,
  /** What the placement policy counts: offers accepted so far and the best CTC among them. */
  placement: {
    offerCount: r.acceptedOfferCount,
    acceptedCtcPaise: r.bestAcceptedCtcPaise === null ? null : Number(r.bestAcceptedCtcPaise),
  },
  profile: {
    departmentId: r.departmentId,
    graduationYear: r.graduationYear,
    gender: r.gender,
    cgpa: r.cgpa?.toString() ?? null,
    activeBacklogs: r.activeBacklogs,
    totalBacklogs: r.totalBacklogs,
    gapYears: r.gapYears,
    ...schoolPercentages(r.academics.map((a) => ({ ...a, score: a.score.toString() }))),
  } satisfies EligibilityProfile,
});

export function createStudentsService(deps: {
  files: Pick<FilesService, 'ownReadyUpload'>;
  settings: Pick<SettingsService, 'institution'>;
  verification: Pick<VerificationService, 'summary'>;
}) {
  const repo = createStudentsRepository;

  const load = async (db: Db, actor: Actor) => {
    const profile = await repo(db).findProfileByUser(actor.id);
    if (!profile) throw notFound('Student profile');
    return profile;
  };

  /** Stores whether the profile is complete and returns it with its review summary. */
  const present = async (db: Db, profile: FullProfile) => {
    const { complete } = profileCompleteness(profile);
    if (complete !== profile.profileCompleted) {
      await repo(db).updateProfile(profile.id, { profileCompleted: complete });
      profile.profileCompleted = complete;
    }
    return toProfile(
      profile,
      await deps.verification.summary(db, profile.id, profile.verificationStatus),
    );
  };

  /** Reads the profile again. */
  const fresh = async (db: Db, actor: Actor) => present(db, await load(db, actor));

  const academicsOpen = (profile: FullProfile) => {
    if (profile.verificationStatus === 'VERIFIED') throw locked();
  };

  /** Grade points cannot exceed the college's CGPA scale (10, 4, ...). */
  const withinScale = async (db: Db, field: string, gradePoint: number) => {
    const scale = Number((await deps.settings.institution(db)).cgpaScale);
    if (gradePoint > scale) {
      throw invalid(field, `A grade point is at most ${scale} at your college.`);
    }
  };

  const ownDocument = async (db: Db, studentId: string, documentId: string | null | undefined) => {
    if (documentId && !(await repo(db).ownsDocument(studentId, documentId))) {
      throw invalid('documentId', 'Choose one of your own documents.');
    }
  };

  /** Runs `write` for the student's profile, then returns the whole refreshed profile. */
  const change =
    <A extends unknown[]>(write: (db: Db, profile: FullProfile, ...args: A) => Promise<unknown>) =>
    async (db: Db, actor: Actor, ...args: A) => {
      await write(db, await load(db, actor), ...args);
      return fresh(db, actor);
    };

  return {
    get: fresh,

    /** The users of the active students an announcement's audience covers. */
    audienceUserIds: async (db: Db, audience: Audience) =>
      (await repo(db).audienceUsers(audience)).map((s) => s.userId),

    /** Verified students as drive eligibility sees them. */
    eligibilityPool: async (db: Db) =>
      (await repo(db).verifiedForEligibility()).map(forEligibility),

    /** The student is placed: counted inside the caller's transaction (offer acceptance). */
    recordAcceptance: (tx: TenantTx, studentId: string, ctcPaise: bigint | null) =>
      recordAcceptance(tx, studentId, ctcPaise),

    /** Who each student is, for staff lists: name, reg no, department code and CGPA. */
    async summaries(db: Db, ids: string[]) {
      const rows = await repo(db).summaries([...new Set(ids)]);
      return new Map(
        rows.map((r) => [
          r.id,
          {
            id: r.id,
            name: r.user.name,
            regNo: r.regNo,
            departmentCode: r.department.code,
            cgpa: r.cgpa === null ? null : r.cgpa.toNumber(),
          },
        ]),
      );
    },

    /** The signed-in student as drive eligibility sees them; null without a profile. */
    async eligibilityOf(db: Db, userId: string) {
      const row = await repo(db).eligibilityByUser(userId);
      return row ? forEligibility(row) : null;
    },

    /** Staff view of any student of the college. */
    async getById(db: Db, id: string) {
      const profile = await repo(db).findProfileById(id);
      if (!profile) throw notFound('Student');
      return present(db, profile);
    },

    update: change(async (db, profile, input: UpdateProfileInput) => {
      const lockedFields = LOCKED_PROFILE_FIELDS.filter((f) => f in input);
      if (profile.verificationStatus === 'VERIFIED' && lockedFields.length > 0) {
        throw locked(lockedFields);
      }
      const active = input.activeBacklogs ?? profile.activeBacklogs;
      const total = input.totalBacklogs ?? profile.totalBacklogs;
      if (active > total) {
        throw invalid('activeBacklogs', 'Active backlogs cannot be more than total backlogs.');
      }
      if (input.cgpa != null) await withinScale(db, 'cgpa', input.cgpa);
      if (input.photoKey) {
        await deps.files.ownReadyUpload(db, profile.userId, input.photoKey, 'PROFILE_PHOTO');
      }
      const { dateOfBirth, cgpa, phone, ...rest } = input;
      const data = {
        ...rest,
        ...(dateOfBirth !== undefined ? { dateOfBirth: fromDay(dateOfBirth) } : {}),
        ...(cgpa !== undefined ? { cgpa: cgpa === null ? null : cgpa.toFixed(2) } : {}),
      };
      if (phone === undefined) await repo(db).updateProfile(profile.id, data);
      else await repo(db).updateProfileAndPhone(profile.id, data, { id: profile.userId, phone });
    }),

    addAcademic: change(async (db, profile, input: AcademicRecordInput) => {
      academicsOpen(profile);
      if (input.scoreType !== 'PERCENTAGE') await withinScale(db, 'score', input.score);
      await ownDocument(db, profile.id, input.documentId);
      written(
        await repo(db).academics.create({ studentId: profile.id, ...academicData(input) }),
        'Result',
      );
    }),

    replaceAcademic: change(async (db, profile, id: string, input: AcademicRecordInput) => {
      academicsOpen(profile);
      if (input.scoreType !== 'PERCENTAGE') await withinScale(db, 'score', input.score);
      await ownDocument(db, profile.id, input.documentId);
      written(await repo(db).academics.update(profile.id, id, academicData(input)), 'Result');
    }),

    removeAcademic: change(async (db, profile, id: string) => {
      academicsOpen(profile);
      written(await repo(db).academics.remove(profile.id, id), 'Result');
    }),

    attachDocument: change(async (db, profile, input: AttachDocumentInput) => {
      const upload = await deps.files.ownReadyUpload(
        db,
        profile.userId,
        input.storageKey,
        'STUDENT_DOCUMENT',
      );
      if (await repo(db).documentByKey(upload.storageKey)) throw duplicate();
      await repo(db).documents.create({
        studentId: profile.id,
        type: input.type,
        semester: input.semester ?? null,
        storageKey: upload.storageKey,
        fileName: upload.fileName,
        mimeType: upload.mimeType,
        sizeBytes: upload.sizeBytes,
      });
    }),

    removeDocument: change(async (db, profile, id: string) => {
      const doc = await repo(db).documents.find(profile.id, id);
      if (!doc) throw notFound('Document');
      if (doc.status === 'VERIFIED') throw locked();
      written(await repo(db).documents.remove(profile.id, id), 'Document');
    }),

    addExperience: change((db, profile, input: ExperienceInput) =>
      repo(db).experiences.create({ studentId: profile.id, ...experienceData(input) }),
    ),
    replaceExperience: change(async (db, profile, id: string, input: ExperienceInput) => {
      written(
        await repo(db).experiences.update(profile.id, id, experienceData(input)),
        'Experience',
      );
    }),
    removeExperience: change(async (db, profile, id: string) => {
      written(await repo(db).experiences.remove(profile.id, id), 'Experience');
    }),

    addProject: change((db, profile, input: ProjectInput) =>
      repo(db).projects.create({ studentId: profile.id, ...projectData(input) }),
    ),
    replaceProject: change(async (db, profile, id: string, input: ProjectInput) => {
      written(await repo(db).projects.update(profile.id, id, projectData(input)), 'Project');
    }),
    removeProject: change(async (db, profile, id: string) => {
      written(await repo(db).projects.remove(profile.id, id), 'Project');
    }),

    addActivity: change((db, profile, input: ActivityInput) =>
      repo(db).activities.create({ studentId: profile.id, ...activityData(input) }),
    ),
    replaceActivity: change(async (db, profile, id: string, input: ActivityInput) => {
      written(await repo(db).activities.update(profile.id, id, activityData(input)), 'Activity');
    }),
    removeActivity: change(async (db, profile, id: string) => {
      written(await repo(db).activities.remove(profile.id, id), 'Activity');
    }),

    addCertification: change(async (db, profile, input: CertificationInput) => {
      await ownDocument(db, profile.id, input.documentId);
      written(
        await repo(db).certifications.create({
          studentId: profile.id,
          ...certificationData(input),
        }),
        'Certification',
      );
    }),
    replaceCertification: change(async (db, profile, id: string, input: CertificationInput) => {
      await ownDocument(db, profile.id, input.documentId);
      written(
        await repo(db).certifications.update(profile.id, id, certificationData(input)),
        'Certification',
      );
    }),
    removeCertification: change(async (db, profile, id: string) => {
      written(await repo(db).certifications.remove(profile.id, id), 'Certification');
    }),
  };
}

export type StudentsService = ReturnType<typeof createStudentsService>;
