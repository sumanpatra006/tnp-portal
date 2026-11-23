import { Prisma, type TenantPrisma } from '@tnp/db';
import type { TenantTx } from '../../utils/db.js';

const isMissing = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025';
const isDuplicate = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

/** Null when the row is not the student's (or does not exist); 'duplicate' on a unique clash. */
async function guarded<T>(op: () => Promise<T>): Promise<T | null | 'duplicate'> {
  try {
    return await op();
  } catch (err) {
    if (isMissing(err)) return null;
    if (isDuplicate(err)) return 'duplicate';
    throw err;
  }
}

const fullProfile = {
  user: { select: { name: true, email: true, phone: true } },
  department: { select: { id: true, code: true, name: true, degreeName: true } },
  academics: { orderBy: [{ level: 'asc' }, { semester: 'asc' }] },
  // Nested reads are not filtered by the tenant client, so soft deletes are excluded here.
  documents: { where: { deletedAt: null }, orderBy: { uploadedAt: 'asc' } },
  experiences: { orderBy: { startDate: 'desc' } },
  projects: { orderBy: { createdAt: 'asc' } },
  activities: { orderBy: [{ startDate: 'desc' }, { createdAt: 'asc' }] },
  certifications: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.StudentProfileInclude;

/** What drive eligibility reads from a profile. */
const eligibilitySelect = {
  id: true,
  departmentId: true,
  graduationYear: true,
  gender: true,
  cgpa: true,
  activeBacklogs: true,
  totalBacklogs: true,
  gapYears: true,
  userId: true,
  placementStatus: true,
  verificationStatus: true,
  acceptedOfferCount: true,
  bestAcceptedCtcPaise: true,
  user: { select: { emailVerifiedAt: true } },
  academics: {
    where: { level: { in: ['TENTH', 'TWELFTH', 'DIPLOMA'] } },
    select: { level: true, scoreType: true, score: true },
  },
} satisfies Prisma.StudentProfileSelect;
/** Marks the student placed and counts the accepted offer, inside the caller's transaction. */
export async function recordAcceptance(tx: TenantTx, studentId: string, ctcPaise: bigint | null) {
  const current = await tx.studentProfile.findFirstOrThrow({
    where: { id: studentId },
    select: { bestAcceptedCtcPaise: true },
  });
  const best = current.bestAcceptedCtcPaise;
  await tx.studentProfile.update({
    where: { id: studentId },
    data: {
      placementStatus: 'PLACED',
      acceptedOfferCount: { increment: 1 },
      bestAcceptedCtcPaise:
        ctcPaise !== null && (best === null || ctcPaise > best) ? ctcPaise : best,
    },
  });
}

export type EligibilityRow = Prisma.StudentProfileGetPayload<{ select: typeof eligibilitySelect }>;

export type FullProfile = Prisma.StudentProfileGetPayload<{ include: typeof fullProfile }>;

type Owned = { studentId: string };
// institutionId is stamped by the tenant client on every create.
const owned = <T>(data: T) => data as T & { institutionId: string };

/**
 * Every query goes through the request's tenant client, and every child row is matched on its
 * student too, so a student only ever reaches their own rows.
 */
export function createStudentsRepository(db: TenantPrisma) {
  return {
    /** Every verified student, with the fields drive eligibility reads. */
    verifiedForEligibility: () =>
      db.studentProfile.findMany({
        where: { verificationStatus: 'VERIFIED' },
        select: eligibilitySelect,
      }),

    /** The user ids of active students inside an audience (a list left empty limits nothing). */
    audienceUsers: ({
      departmentIds,
      graduationYears,
    }: {
      departmentIds?: string[] | undefined;
      graduationYears?: number[] | undefined;
    }) =>
      db.studentProfile.findMany({
        where: {
          user: { status: 'ACTIVE' },
          ...(departmentIds?.length ? { departmentId: { in: departmentIds } } : {}),
          ...(graduationYears?.length ? { graduationYear: { in: graduationYears } } : {}),
        },
        select: { userId: true },
      }),

    /** Name, registration number, department and CGPA for each student id. */
    summaries: (ids: string[]) =>
      db.studentProfile.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          regNo: true,
          cgpa: true,
          user: { select: { name: true } },
          department: { select: { code: true } },
        },
      }),

    /** One student's eligibility fields, by their user id. */
    eligibilityByUser: (userId: string) =>
      db.studentProfile.findFirst({ where: { userId }, select: eligibilitySelect }),

    findProfileByUser: (userId: string) =>
      db.studentProfile.findFirst({ where: { userId }, include: fullProfile }),
    findProfileById: (id: string) =>
      db.studentProfile.findFirst({ where: { id }, include: fullProfile }),

    updateProfile: (id: string, data: Prisma.StudentProfileUncheckedUpdateInput) =>
      db.studentProfile.update({ where: { id }, data }),

    /** The profile's fields and the phone, which lives on the student's user, together. */
    updateProfileAndPhone: (
      id: string,
      data: Prisma.StudentProfileUncheckedUpdateInput,
      user: { id: string; phone: string | null },
    ) =>
      db.$transaction(async (tx) => {
        await tx.user.update({ where: { id: user.id }, data: { phone: user.phone } });
        await tx.studentProfile.update({ where: { id }, data });
      }),

    ownsDocument: async (studentId: string, id: string) =>
      Boolean(await db.document.findFirst({ where: { id, studentId }, select: { id: true } })),

    documentByKey: (storageKey: string) =>
      db.document.findFirst({ where: { storageKey }, select: { id: true } }),

    academics: {
      create: (data: Omit<Prisma.AcademicRecordUncheckedCreateInput, 'institutionId'> & Owned) =>
        guarded(() => db.academicRecord.create({ data: owned(data) })),
      update: (studentId: string, id: string, data: Prisma.AcademicRecordUncheckedUpdateInput) =>
        guarded(() => db.academicRecord.update({ where: { id, studentId }, data })),
      remove: (studentId: string, id: string) =>
        guarded(() => db.academicRecord.delete({ where: { id, studentId } })),
    },

    documents: {
      create: (data: Omit<Prisma.DocumentUncheckedCreateInput, 'institutionId'> & Owned) =>
        db.document.create({ data: owned(data) }),
      find: (studentId: string, id: string) => db.document.findFirst({ where: { id, studentId } }),
      // Soft delete keeps the record for placement history.
      remove: (studentId: string, id: string) =>
        guarded(() =>
          db.$transaction(async (tx) => {
            await tx.academicRecord.updateMany({
              where: { studentId, documentId: id },
              data: { documentId: null },
            });
            await tx.certification.updateMany({
              where: { studentId, documentId: id },
              data: { documentId: null },
            });
            return tx.document.update({
              where: { id, studentId },
              data: { deletedAt: new Date() },
            });
          }),
        ),
    },

    experiences: {
      create: (data: Omit<Prisma.ExperienceUncheckedCreateInput, 'institutionId'> & Owned) =>
        db.experience.create({ data: owned(data) }),
      update: (studentId: string, id: string, data: Prisma.ExperienceUncheckedUpdateInput) =>
        guarded(() => db.experience.update({ where: { id, studentId }, data })),
      remove: (studentId: string, id: string) =>
        guarded(() => db.experience.delete({ where: { id, studentId } })),
    },

    projects: {
      create: (data: Omit<Prisma.ProjectUncheckedCreateInput, 'institutionId'> & Owned) =>
        db.project.create({ data: owned(data) }),
      update: (studentId: string, id: string, data: Prisma.ProjectUncheckedUpdateInput) =>
        guarded(() => db.project.update({ where: { id, studentId }, data })),
      remove: (studentId: string, id: string) =>
        guarded(() => db.project.delete({ where: { id, studentId } })),
    },

    activities: {
      create: (data: Omit<Prisma.ActivityUncheckedCreateInput, 'institutionId'> & Owned) =>
        db.activity.create({ data: owned(data) }),
      update: (studentId: string, id: string, data: Prisma.ActivityUncheckedUpdateInput) =>
        guarded(() => db.activity.update({ where: { id, studentId }, data })),
      remove: (studentId: string, id: string) =>
        guarded(() => db.activity.delete({ where: { id, studentId } })),
    },

    certifications: {
      create: (data: Omit<Prisma.CertificationUncheckedCreateInput, 'institutionId'> & Owned) =>
        guarded(() => db.certification.create({ data: owned(data) })),
      update: (studentId: string, id: string, data: Prisma.CertificationUncheckedUpdateInput) =>
        guarded(() => db.certification.update({ where: { id, studentId }, data })),
      remove: (studentId: string, id: string) =>
        guarded(() => db.certification.delete({ where: { id, studentId } })),
    },
  };
}

export type StudentsRepository = ReturnType<typeof createStudentsRepository>;
