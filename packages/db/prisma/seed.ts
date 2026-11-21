import { PrismaClient, Role } from '@prisma/client';
import { PASSWORD_HASH_PARAMS } from '@tnp/shared';
import argon2 from 'argon2';

const prisma = new PrismaClient();

/** Local development only: every seeded account gets this password. */
const DEV_PASSWORD = 'Password@123456';

// Two tenants so tenancy bugs show up locally.
const INSTITUTIONS = [
  { slug: 'demo-college', name: 'Demo College of Engineering' },
  { slug: 'second-college', name: 'Second College of Engineering' },
] as const;

const TENANT_ROLES = Object.values(Role).filter((role) => role !== Role.SUPER_ADMIN);

const roleSlug = (role: Role) => role.toLowerCase().replaceAll('_', '-');
const roleName = (role: Role) =>
  role
    .split('_')
    .map((w) => w[0] + w.slice(1).toLowerCase())
    .join(' ');

async function main() {
  for (const { slug, name } of INSTITUTIONS) {
    const institution = await prisma.institution.upsert({
      where: { slug },
      update: {},
      // Seeded colleges are set up already, so their admins skip the setup wizard.
      create: {
        name,
        slug,
        onboardingStep: 6,
        onboardingCompletedAt: new Date(),
        policy: { create: {} },
        subscription: { create: { status: 'ACTIVE', plan: { connect: { code: 'starter' } } } },
      },
    });

    for (const role of TENANT_ROLES) {
      const email = `${roleSlug(role)}@${slug}.test`;
      await prisma.user.upsert({
        where: { institutionId_email: { institutionId: institution.id, email } },
        update: {},
        create: { institutionId: institution.id, email, name: `Sample ${roleName(role)}`, role },
      });
    }
    console.log(`seeded ${slug}: ${TENANT_ROLES.length} users`);

    // Until the CSV import exists: a department and unclaimed allow-list rows to register with.
    const department = await prisma.department.upsert({
      where: { institutionId_code: { institutionId: institution.id, code: 'CSE' } },
      update: {},
      create: {
        institutionId: institution.id,
        code: 'CSE',
        name: 'Computer Science and Engineering',
      },
    });
    for (const n of [1, 2, 3]) {
      const regNo = `${slug.split('-')[0]?.toUpperCase()}-CSE-2027-00${n}`;
      await prisma.studentAllowlist.upsert({
        where: { institutionId_regNo: { institutionId: institution.id, regNo } },
        update: {},
        create: {
          institutionId: institution.id,
          regNo,
          email: `student${n}@${slug}.test`,
          name: `Sample Student ${n}`,
          departmentId: department.id,
          graduationYear: 2027,
        },
      });
    }
    console.log(`seeded ${slug}: CSE department and 3 allow-list students`);
  }

  // SUPER_ADMIN has no institution, and Postgres treats NULLs in the unique key as distinct,
  // so upsert by compound key is not possible here.
  const email = 'super-admin@platform.test';
  const existing = await prisma.user.findFirst({ where: { institutionId: null, email } });
  if (!existing) {
    await prisma.user.create({
      data: { email, name: 'Sample Super Admin', role: Role.SUPER_ADMIN },
    });
  }
  console.log('seeded platform super admin');

  // Same Argon2id parameters as the API's password service. Only accounts without a password
  // are touched, so re-running the seed never overwrites a password changed through the app.
  const passwordHash = await argon2.hash(DEV_PASSWORD, {
    type: argon2.argon2id,
    ...PASSWORD_HASH_PARAMS,
  });
  const { count } = await prisma.user.updateMany({
    where: { passwordHash: null, email: { endsWith: '.test' } },
    // With a password they can sign in, so they are active, not invited.
    data: { passwordHash, status: 'ACTIVE' },
  });
  console.log(`set the dev password on ${count} users`);

  // Admin roles cannot sign in until their email is verified.
  await prisma.user.updateMany({
    where: { emailVerifiedAt: null, email: { endsWith: '.test' }, role: { not: Role.STUDENT } },
    data: { emailVerifiedAt: new Date() },
  });
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
