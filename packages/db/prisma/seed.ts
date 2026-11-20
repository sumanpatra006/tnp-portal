import { PrismaClient, Role } from '@prisma/client';

const prisma = new PrismaClient();

// Two tenants so tenancy bugs show up locally. Passwords are set by a later seed step.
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
      create: { name, slug },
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
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
