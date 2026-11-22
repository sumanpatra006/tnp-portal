/**
 * Load-test data (tests/load): a separate college with 2,000 verified students and one drive
 * with four open roles, so every run starts from zero applications. Local use only.
 */
import { PrismaClient, Role } from '@prisma/client';
import { PASSWORD_HASH_PARAMS } from '@tnp/shared';
import argon2 from 'argon2';

const prisma = new PrismaClient();

const SLUG = 'load-college';
const STUDENTS = 2000;
const PASSWORD = 'Password@123456';
const DRIVE_TITLE = 'Load test drive';
const ROLES = ['Role A', 'Role B', 'Role C', 'Role D'];
const LPA_PAISE = 10_000_000;

const email = (n: number) => `load-${String(n).padStart(4, '0')}@${SLUG}.test`;
const regNo = (n: number) => `LOAD-${String(n).padStart(4, '0')}`;

async function main() {
  const institution = await prisma.institution.upsert({
    where: { slug: SLUG },
    update: {},
    create: {
      name: 'Load Test College',
      slug: SLUG,
      onboardingStep: 6,
      onboardingCompletedAt: new Date(),
      policy: { create: {} },
      subscription: { create: { status: 'ACTIVE', plan: { connect: { code: 'starter' } } } },
    },
  });
  const institutionId = institution.id;
  const officer = await prisma.user.upsert({
    where: { institutionId_email: { institutionId, email: `tnp-officer@${SLUG}.test` } },
    update: {},
    create: {
      institutionId,
      email: `tnp-officer@${SLUG}.test`,
      name: 'Load Officer',
      role: Role.TNP_OFFICER,
    },
  });
  const department = await prisma.department.upsert({
    where: { institutionId_code: { institutionId, code: 'CSE' } },
    update: {},
    create: {
      institutionId,
      code: 'CSE',
      name: 'Computer Science and Engineering',
      degreeName: 'B.Tech in Computer Science and Engineering',
    },
  });

  // Back to zero applications; resume files go too so each run renders them afresh.
  await prisma.$transaction([
    prisma.applicationEvent.deleteMany({ where: { institutionId } }),
    prisma.resumeSnapshot.deleteMany({ where: { institutionId } }),
    prisma.application.deleteMany({ where: { institutionId } }),
    prisma.resumeFile.deleteMany({ where: { institutionId } }),
  ]);

  const existing = await prisma.user.count({ where: { institutionId, role: Role.STUDENT } });
  if (existing < STUDENTS) {
    const passwordHash = await argon2.hash(PASSWORD, {
      type: argon2.argon2id,
      ...PASSWORD_HASH_PARAMS,
    });
    const numbers = Array.from({ length: STUDENTS - existing }, (_, i) => existing + i + 1);
    const users = await prisma.user.createManyAndReturn({
      data: numbers.map((n) => ({
        institutionId,
        email: email(n),
        name: `Load Student ${n}`,
        role: Role.STUDENT,
        status: 'ACTIVE' as const,
        passwordHash,
        emailVerifiedAt: new Date(),
      })),
      select: { id: true, email: true },
    });
    const numberOf = new Map(users.map((u) => [u.id, Number(u.email.slice(5, 9))]));
    await prisma.studentAllowlist.createMany({
      data: users.map((u) => ({
        institutionId,
        regNo: regNo(numberOf.get(u.id) ?? 0),
        email: u.email,
        name: `Load Student ${numberOf.get(u.id)}`,
        departmentId: department.id,
        graduationYear: 2027,
        claimedAt: new Date(),
      })),
    });
    const profiles = await prisma.studentProfile.createManyAndReturn({
      data: users.map((u, i) => ({
        institutionId,
        userId: u.id,
        regNo: regNo(numberOf.get(u.id) ?? 0),
        departmentId: department.id,
        graduationYear: 2027,
        gender: i % 2 ? ('FEMALE' as const) : ('MALE' as const),
        cgpa: (7 + (i % 30) / 10).toFixed(2),
        skills: [],
        profileCompleted: true,
        verificationStatus: 'VERIFIED' as const,
        submittedAt: new Date(),
        verifiedById: officer.id,
        verifiedAt: new Date(),
        consentAt: new Date(),
      })),
      select: { id: true },
    });
    await prisma.academicRecord.createMany({
      data: profiles.flatMap((p) => [
        {
          institutionId,
          studentId: p.id,
          level: 'TENTH' as const,
          scoreType: 'PERCENTAGE' as const,
          score: '85.00',
          board: 'CBSE',
          passingYear: 2021,
        },
        {
          institutionId,
          studentId: p.id,
          level: 'TWELFTH' as const,
          scoreType: 'PERCENTAGE' as const,
          score: '80.00',
          board: 'CBSE',
          passingYear: 2023,
        },
      ]),
    });
  }

  const company = await prisma.company.upsert({
    where: { institutionId_name: { institutionId, name: 'Load Test Company' } },
    update: {},
    create: { institutionId, name: 'Load Test Company', createdById: officer.id },
  });
  // Open now, closing tomorrow: the moment a popular drive opens.
  const open = {
    status: 'REGISTRATION_OPEN' as const,
    registrationOpensAt: new Date(),
    registrationClosesAt: new Date(Date.now() + 86_400_000),
  };
  const drive = await prisma.drive.findFirst({ where: { institutionId, title: DRIVE_TITLE } });
  if (drive) {
    await prisma.drive.update({ where: { id: drive.id }, data: open });
  } else {
    await prisma.drive.create({
      data: {
        institutionId,
        companyId: company.id,
        title: DRIVE_TITLE,
        description: 'Load test only.',
        type: 'FULL_TIME',
        mode: 'ON_CAMPUS',
        createdById: officer.id,
        ...open,
        jobProfiles: {
          create: ROLES.map((title, i) => ({
            institutionId,
            title,
            ctcPaise: (6 + i) * LPA_PAISE,
          })),
        },
      },
    });
  }
  console.log(`load-college: ${STUDENTS} verified students, "${DRIVE_TITLE}" open with 4 roles`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
