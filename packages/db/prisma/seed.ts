import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const institution = await prisma.institution.upsert({
    where: { slug: 'demo-college' },
    update: {},
    create: { name: 'Demo College of Engineering', slug: 'demo-college' },
  });
  console.log(`seeded institution ${institution.slug} (${institution.id})`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
